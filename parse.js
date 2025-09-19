const fs = require('fs')
const { JSDOM } = require('jsdom')
const smartquotes = require('smartquotes')
const { titleCase } = require('text-case')

const smartQuotes = text => smartquotes(text)

const possessiveTitleCase = text => {
  return titleCase(smartQuotes(text))
    .replace(/\u2019S\b/g, '\u2019s')
    .replace(/ S\b/g, '\u2019s')
}

// Read the HTML file
const html = fs.readFileSync('2025 Systemized Selling Playbook.html', 'utf8')
const dom = new JSDOM(html)
const document = dom.window.document

// Read headings.csv for manual heading structure
let headings = []
try {
  const csvContent = fs.readFileSync('headings.csv', 'utf8')
  const lines = csvContent.split('\n')
  for (let i = 1; i < lines.length; i++) {
    const [tag, heading, lede, image] = lines[i]
      .split(',')
      .map(s => s.replace(/"/g, '').trim())
    if (tag && heading) {
      headings.push({ tag, heading, lede, image })
    }
  }
} catch (error) {
  console.error('Error reading headings.csv:', error.message)
}

// Extract structured content preserving hierarchy and inserting headings
const extractStructuredContent = element => {
  const result = []

  for (const child of element.children) {
    const tagName = child.tagName.toLowerCase()
    const text = child.textContent.trim()

    if (tagName === 'img') {
      const filename = (child.getAttribute('src') || '').split('/').pop()
      const heading = headings.find(h => h.image === filename)
      if (heading?.tag === 'h2') {
        result.push(`## ${heading.heading}`)
        if (heading.lede) result.push(heading.lede)
      }
    } else if (tagName.match(/^h[1-6]$/) && text.length) {
      const csvHeading = headings.find(h => h.heading === text)
      if (csvHeading) {
        const level = '#'.repeat(parseInt(csvHeading.tag[1]))
        result.push(`${level} ${csvHeading.heading}`)
        if (csvHeading.lede) result.push(csvHeading.lede)
      } else {
        const level = tagName.match(/^h[1-2]$/)
          ? '###'
          : '#'.repeat(parseInt(tagName[1]))
        result.push(`${level} ${possessiveTitleCase(text)}`)
      }
    } else if (tagName === 'label' && text.length > 5) {
      // ignores Name, Month, Day, Year, Date
      const forAttr = child.getAttribute('for')
      if (
        text.startsWith('Session ') ||
        text.includes('Discussion Outline') ||
        !forAttr
      ) {
        result.push(`#### ${smartQuotes(text)}`)
      } else {
        const targetInput = document.getElementById(forAttr)
        if (targetInput?.type === 'checkbox') {
          result.push(`- [ ] ${smartQuotes(text)}`)
        } else if (
          targetInput?.tagName.toLowerCase() === 'textarea' ||
          targetInput?.type === 'text'
        ) {
          result.push(`Q: ${smartQuotes(text)}`)
        } else {
          result.push(`- **${smartQuotes(text)}**`)
        }
      }
    } else if (
      tagName === 'div' &&
      child.children.length === 0 &&
      text.length > 10
    ) {
      result.push(smartQuotes(text))
    } else if (child.children.length > 0) {
      result.push(...extractStructuredContent(child))
    }
  }

  return result
}

// Build output starting with h1 and lede
let output = ''
const h1 = headings.find(h => h.tag === 'h1')
if (h1) {
  output += `# ${h1.heading}\n\n`
  if (h1.lede) output += `${h1.lede}\n\n`
}

// Extract structured content from body (this will insert other headings when images are found)
const structuredContent = extractStructuredContent(document.body)
output += structuredContent.join('\n\n')

// Extract JotForm field definitions
let jotformData = null
try {
  const scriptTags = document.querySelectorAll('script')
  for (const script of scriptTags) {
    const content = script.textContent
    if (content.includes('JotForm.paymentExtrasOnTheFly')) {
      const match = content.match(/JotForm\.paymentExtrasOnTheFly\((\[.*?\])\)/)
      if (match) {
        jotformData = JSON.parse(match[1]).filter(item => item !== null)
        break
      }
    }
  }
} catch (error) {
  console.error('Error extracting JotForm data:', error.message)
}

// Write to files
fs.writeFileSync('parsed.md', output)
console.log('parsed.md written successfully')

if (jotformData) {
  fs.writeFileSync('parsed.json', JSON.stringify(jotformData, null, 2))
  console.log('parsed.json written successfully')
} else {
  console.log('No JotForm data found')
}

// Test heading counts
const h1Count = (output.match(/^# /gm) || []).length
const h2Count = (output.match(/^## /gm) || []).length
console.log(`H1: ${h1Count === 1 ? 'PASS' : 'FAIL'} (${h1Count}/1)`)
console.log(`H2: ${h2Count === 10 ? 'PASS' : 'FAIL'} (${h2Count}/10)`)
