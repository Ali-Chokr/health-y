#!/usr/bin/env node
const fs = require('fs')
const path = require('path')

const file = path.resolve(__dirname, '../src/styles/globals.css')
if (!fs.existsSync(file)) {
  console.error('globals.css not found at', file)
  process.exit(0)
}

let src = fs.readFileSync(file, 'utf8')

// Remove CSS comments first (they may contain braces)
src = src.replace(/\/\*[\s\S]*?\*\//g, '')

// Remove :root token blocks and Tailwind v4 @theme token blocks
src = src.replace(/:root\s*{[^{}]*}/g, '')
src = src.replace(/@theme(\s+inline)?\s*{[^{}]*}/g, '')

// Remove the Tailwind v4 import (and v3 @tailwind directives, if any remain)
src = src.replace(/@import\s+["']tailwindcss["']\s*;?/g, '')
src = src.replace(/@tailwind\s+\w+;?/g, '')

// If anything non-whitespace remains, warn and exit non-zero
if (src.trim().length > 0) {
  console.error('ERROR: client/src/styles/globals.css contains non-token content.\nKeep only :root tokens, @theme tokens, comments, and the Tailwind import.\nRemaining content:\n')
  console.error(src.trim().slice(0, 1000))
  process.exit(1)
}

console.log('OK: globals.css contains only allowed content')
process.exit(0)
