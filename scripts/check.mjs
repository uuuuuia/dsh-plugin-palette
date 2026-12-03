/**
 * The browser module id must equal the package name, or the client half never loads.
 * Also checks that the bundle patch inserts this package under the expected row name.
 */
import fs from 'node:fs'

const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8')

const pkg = JSON.parse(read('package.json'))
const client = read('client.js')
const patch = read('cordis.patch.yml')

const failures = []

const idMatch = /^\s*id:\s*'([^']+)',/m.exec(client)
if (idMatch === null) failures.push('client.js: no module id found')
else if (idMatch[1] !== pkg.name) failures.push(`client.js id "${idMatch[1]}" !== package name "${pkg.name}"`)

const patchName = /name:\s*'([^']+)'/m.exec(patch)
if (patchName === null) failures.push('cordis.patch.yml: no package name found')
else if (patchName[1] !== pkg.name) failures.push(`cordis.patch.yml name "${patchName[1]}" !== package name "${pkg.name}"`)

if (pkg.private === true) failures.push('package.json: private is true, npm will refuse to publish')

for (const field of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md']) {
  if (!fs.existsSync(new URL('../' + field, import.meta.url))) failures.push(`missing file: ${field}`)
}

if (failures.length > 0) {
  for (const failure of failures) console.error('x ' + failure)
  process.exit(1)
}
console.log('ok: ' + pkg.name + '@' + pkg.version)
