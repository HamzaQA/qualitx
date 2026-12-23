import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { readFileSync } from 'node:fs';

const month = value => new Date(value.slice(0,7) + '-01T00:00:00Z')
  .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const money = n => n.toLocaleString('en-US');

export async function employeePDF({ name, designation, cnic, start, end, salary, payments }) {
  const doc = await PDFDocument.load(readFileSync(new URL('./public/letterhead.pdf', import.meta.url)));
  const page = doc.getPage(0);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const title = payments ? 'SALARY SLIP' : 'TO WHOM IT MAY CONCERN';
  doc.setTitle(title);
  let y = payments ? 650 : 565;
  function draw(text, x, font = normal, size = 14) {
    page.drawText(text, { x, y, font, size });
  }
  function paragraph(text) {
    let line = '';
    for (const word of text.split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (normal.widthOfTextAtSize(next, 14) > 451) {
        if (normal.widthOfTextAtSize(word,14) > 451) throw new RangeError('Long word');
        draw(line, 72);
        y -= 21;
        line = word;
      } else line = next;
    }
    draw(line, 72);
    y -= 36;
  }
  draw(title, (595 - bold.widthOfTextAtSize(title,18))/2, bold, 18);
  y -= 48;
  const identity = name + (cnic ? ' (CNIC ' + cnic + ')' : '');
  if (!payments) {
    const period = end ? 'worked at Qualitx as ' + designation + ' from ' + month(start) + ' to ' + month(end)
      : 'has been employed at Qualitx as ' + designation + ' since ' + month(start);
    paragraph('This is to certify that ' + identity + ' ' + period + '.' +
      (salary === null ? '' : ' The monthly salary ' + (end ? 'was' : 'is') + ' PKR ' + money(salary) + '.'));
    y -= 10;
    paragraph('Please feel free to contact us for any further information.');
    for (const text of ['Sincerely,', 'Hamza Majid', 'Co-Founder & Director', 'QUALITX']) {
      draw(text, 72, bold, 11);
      y -= 16;
    }
  } else {
    paragraph('Employee name: ' + identity);
    paragraph('Designation: ' + designation);
    draw('Monthly breakdown (PKR)',72,bold);
    y -= 38;
    const rows = [['Details', p => month(p.month)], ['Salary', p => money(p.salary)],
      ['Bonus', p => money(p.bonus)], ['Loan deduction', p => money(p.loan)],
      ['Net salary', p => money(p.salary + p.bonus - p.loan)]];
    for (const [label, value] of rows) {
      if (label === 'Details' || label === 'Net salary')
        page.drawRectangle({ x:62, y:y-10, width:471, height:31, color:rgb(.94,.95,.96) });
      draw(label,72,bold,11);
      payments.forEach((p,i) => {
        const text = value(p);
        draw(text, 523 - (payments.length-1-i)*114 - normal.widthOfTextAtSize(text,11), normal,11);
      });
      y -= 33;
    }
  }
  if (y < 130) throw new RangeError('Content too long');
  return doc.save();
}
