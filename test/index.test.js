'use strict'

const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const http = require('node:http')
const path = require('node:path')
const {after, before, beforeEach, test} = require('node:test')

let server, origin, status, requests

before(async () => {
  server = http.createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    requests.push({method: request.method, url: request.url, headers: request.headers, body})
    response.writeHead(status).end('ok')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  origin = `127.0.0.1:${server.address().port}`
})
beforeEach(() => {
  status = 200
  requests = []
})
after(() => server.close())

function runAction(inputs) {
  const env = {...process.env}
  for (const [name, value] of Object.entries(inputs)) env[`INPUT_${name.toUpperCase()}`] = value
  return new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'index.js')], {env})
    let output = ''
    child.stdout.on('data', chunk => (output += chunk))
    child.stderr.on('data', chunk => (output += chunk))
    child.on('close', code => resolve({code, output}))
  })
}

test('posts the data as JSON', async () => {
  const {code} = await runAction({url: `http://${origin}/hook?a=1`, data: '{"command": "publish", "name": "é"}'})
  assert.equal(code, 0)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].method, 'POST')
  assert.equal(requests[0].url, '/hook?a=1')
  assert.match(requests[0].headers['content-type'], /^application\/json/)
  assert.deepEqual(JSON.parse(requests[0].body), {command: 'publish', name: 'é'})
})

test('posts an empty object by default', async () => {
  assert.equal((await runAction({url: `http://${origin}`})).code, 0)
  assert.equal(requests[0].body, '{}')
})

test('sends credentials in the URL as basic auth', async () => {
  assert.equal((await runAction({url: `http://user:p%40ss@${origin}/`})).code, 0)
  assert.equal(requests[0].headers.authorization, `Basic ${Buffer.from('user:p@ss').toString('base64')}`)
})

test('fails on an error status', async () => {
  status = 500
  const {code, output} = await runAction({url: `http://${origin}/`})
  assert.equal(code, 1)
  assert.match(output, /::error::Request failed with status code 500/)
})

test('fails on invalid JSON without sending a request', async () => {
  const {code, output} = await runAction({url: `http://${origin}/`, data: "{'a': 1}"})
  assert.equal(code, 1)
  assert.match(output, /::error::/)
  assert.equal(requests.length, 0)
})

test('fails on a missing or invalid URL without printing it', async () => {
  assert.equal((await runAction({url: ''})).code, 1)
  const {code, output} = await runAction({url: 'secret-value'})
  assert.equal(code, 1)
  assert.doesNotMatch(output, /secret-value/)
})

test('fails when the connection is refused', async () => {
  const {code, output} = await runAction({url: 'http://127.0.0.1:1/'})
  assert.equal(code, 1)
  assert.match(output, /::error::.+/)
})
