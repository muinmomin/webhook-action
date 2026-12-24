'use strict'

const {EOL} = require('node:os')

const getInput = name => (process.env[`INPUT_${name.toUpperCase()}`] || '').trim()

function setFailed(message) {
  const escaped = message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
  process.stdout.write(`::error::${escaped}${EOL}`)
  process.exitCode = 1
}

function parseUrl(input) {
  if (!input) throw new Error('Input required and not supplied: url')
  // The URL is often a secret, so errors never repeat it.
  if (!URL.canParse(input)) throw new Error('Input url is not a valid URL')
  return new URL(input)
}

async function run() {
  const url = parseUrl(getInput('url'))
  const body = JSON.stringify(JSON.parse(getInput('data') || '{}'))
  const headers = {'Content-Type': 'application/json;charset=utf-8', Accept: 'application/json, text/plain, */*'}

  // fetch refuses URLs that contain credentials, so send them as basic auth.
  if (url.username || url.password) {
    const credentials = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`
    headers.Authorization = `Basic ${Buffer.from(credentials).toString('base64')}`
    url.username = ''
    url.password = ''
  }

  console.log('Sending POST request...')
  const response = await fetch(url, {method: 'POST', headers, body})
  await response.body?.cancel()
  if (!response.ok) throw new Error(`Request failed with status code ${response.status}`)
}

run().catch(error => setFailed(error.cause?.message || error.cause?.code || error.message))
