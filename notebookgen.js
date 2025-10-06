#!/usr/bin/env node
/* notebookgen.js - Tectonic-first build */

const fs = require('fs')
const path = require('path')
const { spawn, spawnSync } = require('child_process')
const through2 = require('through2')
const tmp = require('tmp')
const os = require('os')

const section = ['\\section{', '\\subsection{', '\\subsubsection{']
const extensions = {
  '.cc': 'C++',
  '.cpp': 'C++',
  '.hpp': 'C++',
  '.c': 'C',
  '.java': 'Java',
  '.py': 'Python',
  '.tex': 'Tex',
  '.go': 'Golang'
}

function walk (_path, depth) {
  const DEFAULT_IGNORES = new Set(['.git','node_modules','build','dist','out','__pycache__','.venv','.idea','.vscode'])
  let ans = ''
  depth = Math.min(depth, section.length - 1)
  fs.readdirSync(_path).forEach(function (file) {
    if (file.startsWith('.') && !extensions[path.extname(file)]) return
    const f = path.resolve(_path, file)
    const stat = fs.lstatSync(f)
    if (stat.isDirectory()) {
      if (DEFAULT_IGNORES.has(file)) return
      ans += '\n' + section[depth] + file + '}\n' + walk(f, depth + 1)
    } else if (path.extname(f) in extensions) {
      ans += '\n' + section[depth] + file.split('.')[0] + '}\n'
      if (path.extname(f) !== '.tex') {
        ans += `\\begin{lstlisting}[language=${extensions[path.extname(f)]}]\n` +
               fs.readFileSync(f) +
               '\\end{lstlisting}\n'
      } else {
        ans += fs.readFileSync(f)
      }
    }
  })
  return ans
}

function normalizeUnixStyle (currentPath) {
  if (os.type() === 'Windows_NT') return currentPath.replace(/\\/g, '/')
  return currentPath
}

function hasCmd (cmd) {
  if (process.platform === 'win32') {
    return spawnSync('where', [cmd], { stdio: 'ignore' }).status === 0
  }
  return spawnSync('which', [cmd], { stdio: 'ignore' }).status === 0
}

function compilePDF (ans, texPath, tmpobj, engine) {
  const cwd = tmpobj.name
  const base = path.basename(texPath)
  const outPDF = path.join(cwd, base.replace(/\.tex$/, '.pdf'))
  const outLOG = path.join(cwd, base.replace(/\.tex$/, '.log'))

  let cmd = (engine || 'tectonic').toLowerCase()
  if (cmd === 'auto') cmd = hasCmd('tectonic') ? 'tectonic' : 'pdflatex'
  if (!hasCmd(cmd)) {
    console.error(`No se encontró el motor '${cmd}' en PATH`)
    return
  }

  const args = (cmd === 'tectonic')
    ? ['--keep-logs', '--keep-intermediates', base] // Tectonic maneja re-runs
    : ['-interaction=nonstopmode', base]            // pdflatex

  console.log(`[notebookgen] tmpdir: ${cwd}`)
  console.log(`[notebookgen] engine: ${cmd} ${args.join(' ')}`)

  const proc = spawn(cmd, args, { cwd, env: process.env })
  proc.stdout.on('data', (d) => process.stdout.write(d))
  proc.stderr.on('data', (d) => process.stderr.write(d))

  proc.on('error', (err) => console.error(err))
  proc.on('exit', (code, signal) => {
    fs.access(outPDF, (err) => {
      if (err) {
        console.error(`Not generated ${code} : ${signal}`)
        fs.access(outLOG, (e2) => {
          if (!e2) console.error(`[notebookgen] Revisa el log: ${outLOG}`)
          else console.error('[notebookgen] No se encontró LOG. ¿Falló muy temprano?')
        })
        return
      }
      const s = fs.createReadStream(outPDF)
      s.pipe(ans)
      s.on('close', () => tmpobj.removeCallback())
    })
  })
}

function buildWithEngine (doc, engine) {
  const tmpobj = tmp.dirSync({ unsafeCleanup: true })
  const texPath = path.join(tmpobj.name, '_notebook.tex')

  const ans = through2()
  ans.readable = true
  const input = fs.createWriteStream(texPath)
  input.end(doc)
  input.on('close', function () {
    compilePDF(ans, texPath, tmpobj, engine)
  })

  return ans
}

function replaceParams (template, params) {
    return template.replace(/\$\{(author|initials|fontSize|columns|paper|image|title)\}/g,
    (_, k) => (params[k] != null ? params[k] : ''))
}

module.exports = function (_path, options) {
  options = options || {}
  options.output = options.output || './notebook.pdf'
  options.author = options.author || ''
  options.initials = options.initials || ''
  options.engine = options.engine || 'tectonic' // 'tectonic' | 'pdflatex' | 'auto'
  options.columns = options.columns || '2'
  options.paper = options.paper || 'letterpaper'
  let size = String(options.size || '10')
  if (!/pt$/i.test(size)) size += 'pt'

  let image = ''
  if (options.image) {
    image = '\\centering{\\includegraphics[width=3.5cm]{' +
            normalizeUnixStyle(path.resolve(options.image)) + '}}'
  }

  let template = fs.readFileSync(path.join(__dirname, 'template_header.tex'), 'utf8')
  template = replaceParams(template, {
    author: options.author,
    initials: options.initials,
    fontSize: size,
    columns: options.columns,
    paper: options.paper,
    image,
    title: options.title || 'Team notebook'
  })

  template += walk(_path, 0)
  template += '\\end{multicols}\n\\end{document}'

  buildWithEngine(template, options.engine).pipe(fs.createWriteStream(options.output))
}

