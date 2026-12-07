import assert from 'node:assert/strict'
import http from 'node:http'
import { checkResult } from '../src/matcher'
import { run } from '../src/index'

async function testMatcherUndefined () {
  // 'in' matcher on undefined, null, and non-iterable values should return false without throwing
  assert.equal(checkResult(undefined, [{ in: 'Electronics' }]).passed, false)
  assert.equal(checkResult(null, [{ in: 'Electronics' }]).passed, false)
  assert.equal(checkResult(123, [{ in: 'Electronics' }]).passed, false)
  assert.equal(checkResult(['Electronics'], [{ in: 'Electronics' }]).passed, true)
  assert.equal(checkResult('Electronics Store', [{ in: 'Electronics' }]).passed, true)

  // 'nin' matcher on undefined, null, and non-iterable values should return true without throwing
  assert.equal(checkResult(undefined, [{ nin: 'Electronics' }]).passed, true)
  assert.equal(checkResult(null, [{ nin: 'Electronics' }]).passed, true)
  assert.equal(checkResult(123, [{ nin: 'Electronics' }]).passed, true)
  assert.equal(checkResult(['Electronics'], [{ nin: 'Electronics' }]).passed, false)

  // 'match' matcher on undefined and null should return false (not coerce to "undefined"/"null")
  assert.equal(checkResult(undefined, [{ match: 'undefined' }]).passed, false)
  assert.equal(checkResult(null, [{ match: 'null' }]).passed, false)
  assert.equal(checkResult(200, [{ match: '^200$' }]).passed, true)
  assert.equal(checkResult('hello', [{ match: '^hel' }]).passed, true)

  // Regex literal string expected value on undefined/null should return false
  assert.equal(checkResult(undefined, '/undefined/').passed, false)
  assert.equal(checkResult(null, '/null/').passed, false)
  assert.equal(checkResult('hello', '/^hel/').passed, true)
}

async function testHttpJsonpathIsolation () {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(
      JSON.stringify({
        name: 'Widget',
        items: [],
        status: 'Done',
      })
    )
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Failed to bind test server')
  }
  const url = `http://127.0.0.1:${address.port}`

  try {
    const { result } = await run({
      version: '1.1',
      name: 'JSONPath isolation test',
      tests: {
        test: {
          steps: [
            {
              name: 'check',
              http: {
                url,
                method: 'GET',
                check: {
                  status: 200,
                  jsonpath: {
                    '$.name': [{ eq: 'Widget' }],
                    '$.status': [{ eq: 'Done' }],
                    '$.items[*].category': [{ in: 'Electronics' }],
                  },
                },
              },
            },
          ],
        },
      },
    })

    const step = result.tests[0].steps[0]
    const jsonpathChecks = step.checks?.jsonpath as Record<string, any>
    assert.equal(jsonpathChecks['$.name'].passed, true)
    assert.equal(jsonpathChecks['$.name'].given, 'Widget')
    assert.equal(jsonpathChecks['$.status'].passed, true)
    assert.equal(jsonpathChecks['$.status'].given, 'Done')
    assert.equal(jsonpathChecks['$.items[*].category'].passed, false)
    assert.equal(jsonpathChecks['$.items[*].category'].given, undefined)
    assert.equal(step.passed, false)
  } finally {
    server.close()
  }
}

async function main () {
  await testMatcherUndefined()
  await testHttpJsonpathIsolation()
  console.log('All jsonpath/matcher tests passed!')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
