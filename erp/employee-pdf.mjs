import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { readFileSync } from 'node:fs';

const month = value => new Date(value.slice(0,7) + '-01T00:00:00Z')
  .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const money = n => n.toLocaleString('en-US');

export const fuelAllowance = 5000;

export function salaryBreakdown({ salary, bonus }) {
  return [salary - fuelAllowance, fuelAllowance, bonus, salary + bonus];
}

export async function employeePDF({ current, name, designation, cnic, start, end, salary, payments }) {
  const doc = await PDFDocument.load(readFileSync(new URL('./public/letterhead.pdf', import.meta.url)));
  const page = doc.getPage(0);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const title = payments ? 'SALARY SLIP' : 'TO WHOM IT MAY CONCERN';
  doc.setTitle(title);
  let y = payments ? 680 : 565;
  function draw(text, x, font = normal, size = 14) {
    page.drawText(text, { x, y, font, size });
  }
  function paragraph(...runs) {
    let x = 72;
    let space = 0;
    for (const run of runs) {
      const font = typeof run === 'string' ? normal : bold;
      const text = typeof run === 'string' ? run : run.bold;
      for (const word of text.split(/(\s+)/).filter(Boolean)) {
        if (/^\s+$/.test(word)) {
          space = font.widthOfTextAtSize(' ',14);
          continue;
        }
        const width = font.widthOfTextAtSize(word,14);
        if (width > 451) throw new RangeError('Long word');
        if (x + space + width > 523) {
          x = 72;
          y -= 21;
          space = 0;
        }
        draw(word,x+space,font);
        x += space + width;
        space = 0;
      }
    }
    y -= 36;
  }
  draw(title, (595 - bold.widthOfTextAtSize(title,18))/2, bold, 18);
  y -= 48;
  const identity = name + (cnic ? ' (CNIC ' + cnic + ')' : '');
  if (!payments) {
    paragraph('This is to certify that ', {bold:name},
      ...(cnic ? [' (CNIC ', {bold:cnic}, ')'] : []),
      end ? ' worked at Qualitx as ' : ' has been employed at Qualitx as ',
      {bold:designation}, end ? ' from ' : ' since ', {bold:month(start)},
      ...(end ? [' to ', {bold:month(end)}] : []), '.',
      ...(salary === null ? [] : [end ? ' The monthly salary was ' : ' The monthly salary is ',
        {bold:'PKR ' + money(salary)}, '.']));
    y -= 10;
    paragraph('Please feel free to contact us for any further information.');
    for (const text of ['Sincerely,', 'Hamza Majid', 'Co-Founder & Director', 'QUALITX']) {
      draw(text, 72, bold, 11);
      y -= 16;
    }
  } else {
    paragraph('Employee name: ' + identity);
    paragraph('Designation: ' + designation);
    if (current) paragraph('Currently employed at Qualitx.');
    const headings = ['Basic Salary', 'Fuel Allowance', 'Bonus', 'Total Salary'];
    function columns(values, font, size) {
      values.forEach((text,i) => {
        const right = 169 + i * 118;
        draw(text, right - font.widthOfTextAtSize(text, size), font, size);
      });
    }
    for (const payment of payments) {
      draw(month(payment.month) + ' (PKR)', 72, bold, 12);
      y -= 25;
      page.drawRectangle({ x:62, y:y-8, width:472, height:24, color:rgb(.94,.95,.96) });
      const line = (x1,y1,x2,y2) => page.drawLine({
        start:{x:x1,y:y1}, end:{x:x2,y:y2}, thickness:0.7, color:rgb(.27,.31,.36),
      });
      for (let i=0;i<=4;i++) line(62+i*118,y+16,62+i*118,y-32);
      for (const offset of [16,-8,-32]) line(62,y+offset,534,y+offset);
      columns(headings, bold, 11);
      y -= 24;
      columns(salaryBreakdown(payment).map(money), normal, 11);
      if (payment.loan) {
        y -= 23;
        draw('Loan deduction: PKR ' + money(payment.loan) + '     Net paid: PKR ' +
          money(payment.salary + payment.bonus - payment.loan),72,normal,10);
      }
      y -= 28;
    }
  }
  if (y < 130) throw new RangeError('Content too long');
  return doc.save();
}
