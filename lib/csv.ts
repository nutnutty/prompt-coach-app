import crypto from 'crypto'

export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i]
    const next = csvText[i + 1]

    if (ch === '"') {
      if (inQuotes && next === '"') {
        field += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (!inQuotes && ch === ',') {
      row.push(field)
      field = ''
      continue
    }

    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && next === '\n') i += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      continue
    }

    field += ch
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter(r => r.some(cell => cell.trim().length > 0))
}

export function toObjects(rows: string[][]): Array<Record<string, string>> {
  if (rows.length === 0) return []
  const [header, ...body] = rows
  const normalizedHeader = header.map(h => h.trim())

  return body.map(row => {
    const obj: Record<string, string> = {}
    normalizedHeader.forEach((key, index) => {
      obj[key] = (row[index] || '').trim()
    })
    return obj
  })
}

export function checksumOf(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex')
}
