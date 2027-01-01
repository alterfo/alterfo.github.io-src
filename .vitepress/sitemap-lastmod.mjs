import { execFileSync } from 'node:child_process'

export function gitLastModifiedDate(path, cwd) {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', path], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : ''
  } catch {
    return ''
  }
}
