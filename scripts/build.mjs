import fs from 'node:fs';
const pages=JSON.parse(fs.readFileSync('content/site.json','utf8'));
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const services=[['01','Manual testing','A human eye for the details automation can miss.','Explore user journeys, edge cases, and real-world scenarios with careful exploratory and functional testing.',['Functional testing','Exploratory testing','Regression testing'],'◎'],['02','Test automation','Build confidence into every release.','Create repeatable test coverage that fits your development workflow and catches regressions early.',['Automation frameworks','UI & API testing','Continuous testing'],'⌘'],['03','Quality consulting','Make quality part of how you build.','Bring structure to your testing strategy, processes, and delivery through independent quality assurance.',['QA strategy','Process reviews','Quality management'],'↗'],['04','Project management','Keep your team moving in the right direction.','Bring leadership, coordination, and clear priorities to your software delivery lifecycle.',['Delivery planning','Team coordination','Project oversight'],'◇']];
const link=(url,text,cls='')=>`<a class="${cls}" href="${url}">${text}</a>`;
const serviceCards=()=>services.map(([n,t,k,d,tags,icon])=>`<a class="service-card" href="/services/${n==='03'?'':`#service-${n}`}"><div class="service-top"><span class="service-icon">${icon}</span><span>${n} /</span></div><h3>${t}</h3><p>${k}</p><div class="service-bottom"><span>${tags[0]}</span><span class="circle-arrow">↗</span></div></a>`).join('');
const articles=pages.slice(9);
const blogCards=()=>articles.map((p,i)=>`<a class="blog-card" href="/${p.slug}/"><div class="blog-art art-${i}"><span>${['{ }','✓','↻'][i]}</span><small>THE QUALITY JOURNAL</small></div><div class="blog-meta">${['AUTOMATION','QUALITY ASSURANCE','AGILE TESTING'][i]} <span>INSIGHTS ↗</span></div><h3>${esc(p.title)}</h3><span class="read">Read story <span>↗</span></span></a>`).join('');
const eyebrow=t=>`<p class="eyebrow"><span></span>${t}</p>`;
const testimonials=JSON.parse(fs.readFileSync('content/testimonials.json','utf8'));
const testimonialSlider=()=>`<div class="testimonial-slider" role="region" aria-roledescription="carousel" aria-label="Client testimonials" tabindex="0"><div class="testimonial-slides" aria-live="off">${testimonials.map((t,i)=>`<blockquote class="testimonial-slide" role="group" aria-roledescription="slide" aria-label="${i+1} of ${testimonials.length}"><span class="quote-mark">“</span><p>${esc(t.quote)}</p><footer><span class="avatar">${esc(t.initials)}</span><div><strong>${esc(t.name)}</strong><span>${esc(t.role)}</span></div><small>CLIENT TESTIMONIAL</small></footer></blockquote>`).join('')}</div><div class="testimonial-controls" hidden><div class="testimonial-dots">${testimonials.map((t,i)=>`<button type="button" class="testimonial-dot" aria-label="Show testimonial from ${esc(t.name)}" aria-pressed="${i===0}" data-slide="${i}"></button>`).join('')}</div><span class="testimonial-counter">01 / ${String(testimonials.length).padStart(2,'0')}</span><button type="button" class="testimonial-rotation" aria-label="Pause slideshow">Pause</button><button type="button" class="testimonial-prev" aria-label="Previous testimonial">←</button><button type="button" class="testimonial-next" aria-label="Next testimonial">→</button></div></div>`;
const heroSlides = [
  {
    file: 'hero-qa-testing.jpg',
    alt: 'A QA engineer reviewing software test results',
    caption: 'Software testing',
    headline: 'Find the bugs',
    accent: 'before users do.',
    description: 'Catch the issues that interrupt real customer journeys and fix them before your next release goes live.',
  },
  {
    file: 'hero-qa-devices.jpg',
    alt: 'A QA engineer comparing an app across a phone, tablet, and laptop',
    caption: 'Cross-device testing',
    headline: 'Make every screen',
    accent: 'feel right.',
    description: 'Give customers a consistent experience across the phones, tablets, and browsers they actually use.',
  },
  {
    file: 'hero-qa-automation.jpg',
    alt: 'An engineer reviewing automated test runs across two monitors',
    caption: 'Test automation',
    headline: 'Ship faster.',
    accent: 'Catch regressions early.',
    description: 'Run repeatable checks as your code changes so your team can spend less time retesting and more time building.',
  },
  {
    file: 'hero-qa-performance.jpg',
    alt: 'Two engineers reviewing software performance charts together',
    caption: 'Performance testing',
    headline: 'Ready for',
    accent: 'the traffic spike?',
    description: 'See how your product behaves under load and find the bottlenecks before your busiest day.',
  },
];

function heroMessaging() {
  const variants = render => heroSlides.map((slide, index) =>
    `<span aria-hidden="${index !== 0}">${render(slide)}</span>`
  ).join('');

  return `<h1>${variants(({ headline, accent }) => `${esc(headline)} <em>${esc(accent)}</em>`)}</h1>
    <p class="hero-description hero-variants">${variants(({ description }) => esc(description))}</p>`;
}

function heroCarousel() {
  return `<section class="hero-carousel" aria-label="Quality assurance in practice" aria-roledescription="carousel">
    <div class="hero-slides" aria-live="off">
      ${heroSlides.map(({ file, alt, caption }, index) => `<figure class="hero-slide"${index ? ' hidden' : ''}>
        <img src="/assets/${file}" alt="${alt}" width="880" height="1100"${index ? ' loading="lazy"' : ' fetchpriority="high"'}>
        <figcaption>${caption}</figcaption>
      </figure>`).join('')}
    </div>
    <div class="hero-slide-controls" hidden>
      <button type="button" class="hero-rotation" aria-label="Pause slideshow">Pause</button>
      <button type="button" data-hero-step="-1" aria-label="Previous slide">←</button>
      <button type="button" data-hero-step="1" aria-label="Next slide">→</button>
    </div>
  </section>`;
}

const home=()=>`<section class="hero wrap"><div class="hero-copy">${eyebrow('YOUR INDEPENDENT QUALITY PARTNER')}${heroMessaging()}<div class="hero-actions">${link(bookingUrl,bookingLabel,'booking-link hero-booking')}${link('/services/','Explore our services <span>→</span>','secondary')}</div><div class="hero-note"><span class="mini-check">✓</span> Independent expertise. Integrated with your team.</div></div>${heroCarousel()}</section><div class="capability-strip"><div class="wrap"><span>QUALITY ACROSS YOUR STACK</span><p>Web applications <b>✳</b> Mobile experiences <b>✳</b> Desktop software <b>✳</b> Data systems</p></div></div><section class="section wrap" id="expertise"><div class="section-heading"><div>${eyebrow('WHAT WE DO')}<h2>Big on quality.<br>Precise on the details.</h2></div><p>From your first test plan to your next big release, we bring the expertise to help you build with confidence.</p></div><div class="services-grid">${serviceCards()}</div></section><section class="difference"><div class="wrap difference-grid"><div class="editorial-image"><img src="/assets/2024-02-about-one-img-1.jpg" alt="A collaborative software team at work" loading="lazy"><div class="image-caption"><span>OUR MINDSET</span><strong>Your product.<br>Our shared responsibility.</strong></div></div><div class="difference-copy">${eyebrow('THE QUALITX DIFFERENCE')}<h2>More than testers.<br>Your quality partners.</h2><p>Quality isn’t something you add at the end. We work alongside your team to understand your product, challenge assumptions, and make every release better.</p><div class="principle"><span>01</span><div><h3>Independent perspective</h3><p>A fresh set of eyes. An honest assessment. Your users’ experience comes first.</p></div></div><div class="principle"><span>02</span><div><h3>Built around your team</h3><p>Practical testing that fits your product, your processes, and your priorities.</p></div></div><div class="principle"><span>03</span><div><h3>Quality that goes deeper</h3><p>We look beyond individual defects to strengthen the way your software is built.</p></div></div>${link('/about-us/','Get to know Qualitx <span>↗</span>','text-link')}</div></div></section><section class="brand-banner wrap"><div class="banner-surface"><img src="/assets/quality-banner.png" alt="" loading="lazy"><div class="banner-copy">${eyebrow('QUALITY AT EVERY LAYER')}<h2>Small details.<br>Extraordinary difference.</h2><p>Bring clarity to complex software.<br>Build confidence into what comes next.</p>${link('/services/','Discover our expertise <span>↗</span>','text-link')}</div></div></section><section class="section wrap process-section"><div class="section-heading"><div>${eyebrow('HOW WE WORK')}<h2>A clear path to<br>better software.</h2></div><p>Thoughtful at every step. Connected to your goals from day one.</p></div><div class="process-grid">${[['Discover','We understand your product, users, and the risks that matter most.'],['Plan','We shape the right testing strategy and define what quality means for you.'],['Test','We explore, automate, and investigate—with clear, actionable findings.'],['Improve','We help your team learn from each release and strengthen the next.']].map(([t,d],i)=>`<div class="process-item"><div><span>0${i+1}</span><b>↗</b></div><h3>${t}</h3><p>${d}</p></div>`).join('')}</div></section><section class="quote-section"><div class="wrap quote-layout"><div>${eyebrow('IN OUR CLIENTS’ WORDS')}<h2>Good work.<br>Lasting partnerships.</h2><div class="stars" aria-label="Client testimonial">✳ ✳ ✳</div></div>${testimonialSlider()}</div></section><section class="startup wrap"><img class="startup-banner-image" src="/assets/startup-banner.png" alt="" loading="lazy"><div><span class="startup-icon">↗</span>${eyebrow('FOR THE NEXT BIG THING')}<h2>Starting something?<br>Start with quality.</h2><p>Give your product a strong foundation with our Startup Support Program.</p>${link('/startup-support-program/','Explore startup support <span>↗</span>','text-link')}</div></section><section class="section wrap journal"><div class="section-heading"><div>${eyebrow('THE QUALITY JOURNAL')}<h2>A little perspective.<br>A lot of possibility.</h2></div>${link('/blogs/','All insights <span>↗</span>','text-link')}</div><div class="blog-grid">${blogCards()}</div></section>`;
const startupUrl = '/startup-support-program/';
const startupTitle = 'Startup Support Program';
const nav=[['/','Home'],['/services/','Services'],['/our-domain/','Our domain'],['/about-us/','About us'],[startupUrl,startupTitle],['/blogs/','Insights']];
const pageIntro={services:['','Services',''],'about-us':['MEET QUALITX','Quality is our craft.<br>People are our purpose.','An independent software testing partner with a shared commitment to your success.'],'our-domain':['WHERE WE WORK','Different products.<br>The same commitment.','From e-commerce to AI, we bring careful testing to the products and workflows your business depends on.'],'blogs':['THE QUALITY JOURNAL','Ideas worth testing.','Perspectives on software testing, automation, and the craft of building better products.'],'contact-us':['LET’S CONNECT','Your next great release<br>starts here.','Tell us what you’re building. Let’s explore how we can help you deliver it with confidence.']};
const domains=[['E-commerce','Every step, from discovery to checkout.','Product discovery · Cart & checkout · Order journeys','↗'],['Blockchain','Confidence in connected transactions.','Transaction flows · Integrations · Data consistency','◇'],['Healthcare','Careful testing for considered experiences.','User workflows · Access controls · Data handling','✚'],['Cloud sharing','Keep collaboration moving smoothly.','File sharing · Permissions · Synchronisation','☁'],['E-learning','Make every learning journey work.','Course access · Assessments · Learner journeys','⌘'],['Finance','Precision where every detail matters.','Calculations · Transaction workflows · Reporting','≋'],['ERP','Bring clarity to complex operations.','Business workflows · Integrations · Data accuracy','▦'],['POS','Keep the point of sale on point.','Checkout flows · Inventory updates · Receipts','⌁'],['Insurance','Test the full policy journey.','Policy workflows · Claims journeys · User access','◎'],['Freight & logistics','Confidence from origin to destination.','Shipment workflows · Tracking · Operational data','⇄'],['Property & sales','Support each step of the customer journey.','Listings · Lead journeys · Sales workflows','⌂'],['Artificial intelligence','Question the output. Understand the behaviour.','Input scenarios · Output evaluation · Regression checks','✳']];
const domainPage=()=>`<div class="page-lead"><div>${eyebrow('CONTEXT MAKES THE DIFFERENCE')}<h2>Your industry.<br>Our quality mindset.</h2></div><p>Great testing starts with understanding how your software is used. We bring an independent perspective to the workflows, integrations, and everyday details that matter to your business.</p></div><div class="domain-grid">${domains.map(([title,sub,focus,icon],i)=>`<article class="domain-card"><div class="domain-top"><span class="service-icon">${icon}</span><small>${String(i+1).padStart(2,'0')} /</small></div><h3>${title}</h3><p>${sub}</p><div class="domain-focus"><span>EXAMPLE TESTING FOCUS</span><p>${focus}</p></div></article>`).join('')}</div><section class="domain-bottom"><div>${eyebrow('ACROSS PRODUCTS AND PLATFORMS')}<h2>Different environments.<br>One quality standard.</h2><p>We test web, mobile, and desktop applications, alongside information systems and their integrations.</p></div><div class="platform-list">${[['01','Web applications','Clear journeys across browsers and user scenarios.'],['02','Mobile experiences','Thoughtful testing of how people use your product on the move.'],['03','Desktop & information systems','Attention to functionality, data, and connected workflows.']].map(([n,t,d])=>`<div class="principle"><span>${n}</span><div><h3>${t}</h3><p>${d}</p></div></div>`).join('')}</div></section><aside class="page-callout"><div><h3>Don’t see your domain?</h3><p>Tell us about your product. Let’s explore the testing approach it needs.</p></div>${link(bookingUrl,'Talk to our team <span>↗</span>','button')}</aside>`;
const aboutPage=()=>`<section class="about-story"><div>${eyebrow('THE STORY BEHIND THE NAME')}<h2>Quality isn’t just<br>in our name.<br><em>It’s how we think.</em></h2><p>Qualitx is an independent software testing and information systems quality assurance company. Our name comes from quality—and that idea shapes the way we approach every product.</p><p>We work with teams to examine their software carefully, understand its risks, and make quality a part of the development lifecycle.</p><a class="text-link" href="/services/">Discover our expertise <span>↗</span></a></div><div class="about-brand-panel"><span class="about-panel-label">HOUSE WHERE QUALITY MEETS</span><img src="/assets/qualitx-mark-transparent.png" alt="Qualitx brand mark"><div><span>INDEPENDENT THINKING</span><strong>A shared commitment<br>to better software.</strong></div></div></section><section class="belief-section"><div class="page-lead"><div>${eyebrow('WHAT GUIDES US')}<h2>A clear purpose.<br>A consistent approach.</h2></div><p>Our work begins with a simple belief: quality deserves attention at every stage of building software.</p></div><div class="belief-grid">${[['01','Our motto','House Where Quality Meets','A promise to bring a quality mindset to the everyday work of making and testing software.'],['02','Our vision','Better software. Stronger businesses.','To help businesses succeed in a changing digital world through thoughtful software quality assurance.'],['03','Our mission','Make quality part of the journey.','To help our clients build robust, effective software through testing that focuses on their needs and supports their goals.']].map(([n,t,k,d])=>`<article class="belief-card"><span>${n} / ${t.toUpperCase()}</span><h3>${k}</h3><p>${d}</p></article>`).join('')}</div></section><section class="about-scope"><div>${eyebrow('A BROADER VIEW OF QUALITY')}<h2>Beyond the defect.<br>Into the bigger picture.</h2><p>Software quality reaches beyond individual test cases. Our work also considers information systems, IT infrastructure, and the processes that connect them.</p>${link('/our-domain/','Explore our domains <span>↗</span>','text-link')}</div><div class="scope-grid">${[['Software & systems','Independent assessment of applications and information systems.'],['Security & assurance','Security reviews, penetration testing, and attention to data leakage risks.'],['Processes & controls','Quality reviews across procedures, controls, data, hardware, and networks.'],['Practical partnership','Adaptable testing approaches aligned with the needs of your product and team.']].map(([t,d])=>`<article><span>↗</span><h3>${t}</h3><p>${d}</p></article>`).join('')}</div></section><section class="leadership-section"><div class="page-lead"><div>${eyebrow('OUR LEADERSHIP')}<h2>People behind<br>the quality.</h2></div><p>A shared focus on thoughtful testing, clear communication, and dependable collaboration.</p></div><div class="leadership-grid"><article class="leader-card"><div class="leader-monogram" aria-hidden="true">HM<span>✳</span></div><div><h3>Hamza Majid</h3><p>Co-founder</p></div></article><article class="leader-card"><div class="leader-monogram" aria-hidden="true">AR<span>✳</span></div><div><h3>Abdul Rehman</h3><p>Leadership</p></div></article></div></section><aside class="page-callout"><div><h3>Good software starts with a conversation.</h3><p>Tell us what you’re building and where quality can make a difference.</p></div>${link(bookingUrl,'Meet your QA partner <span>↗</span>','button')}</aside>`;
const serviceIcons = {
  'Manual testing': ['01', 'manual.png'],
  'Automation testing': ['02', 'automation.png'],
  'Project management': ['04', 'project.png'],
  'API Testing': ['api-testing', 'api.svg'],
  'UI/UX testing': ['ui-ux-testing', 'usability.png'],
  'Performance Testing': ['performance-testing', 'performance.svg'],
  'Cross Browser testing': ['cross-browser-testing', 'browser.png'],
  'Mobile App testing': ['mobile-app-testing', 'mobile.svg'],
};

function serviceTiles(page) {
  const tiles = page.blocks.map((block, index) => {
    if (block.tag !== 'h3') return '';
    const [id, icon] = serviceIcons[block.text];
    const description = page.blocks[index + 1].text;

    return `<article class="service-tile" id="service-${id}">
      <img src="/assets/services/${icon}" alt="" width="120" height="120" loading="lazy">
      <h2>${esc(block.text)}</h2>
      <p>${esc(description)}</p>
    </article>`;
  });
  return `<div class="service-tiles">${tiles.join('')}</div>`;
}

const startupOffers = [
  ['Software quality assurance', 'Test your application for reliability, performance, and security before customers depend on it.'],
  ['Test management', 'Organize test cases, suites, and runs so your team can manage coverage as your product grows.'],
  ['Reporting and insights', 'Use dashboards and reports to understand test progress and see which areas need attention.'],
  ['Execution tracking', 'Capture results and review past test runs so you can plan the next release with a clear view of what has been tested.'],
];

function startupPage() {
  return `<section class="startup-hero wrap">
    <div>
      <h1>${startupTitle}</h1>
      <p>Get software testing and practical guidance for your startup, even when your team has a limited QA budget.</p>
      <div class="startup-actions">
        ${link(bookingUrl, bookingLabel, 'booking-link')}
        ${link('#startup-offers', 'Explore the program <span aria-hidden="true">↓</span>', 'secondary')}
      </div>
    </div>
    <img src="/assets/startup-banner.png" alt="" width="1774" height="887" fetchpriority="high">
  </section>
  <section class="startup-offers" id="startup-offers" aria-labelledby="startup-offers-title">
    <div class="wrap startup-section">
      <h2 id="startup-offers-title">What Qualitx offers</h2>
      <div class="startup-grid">
        ${startupOffers.map(([title, description]) => `<article class="startup-card">
          <h3>${title}</h3>
          <p>${description}</p>
        </article>`).join('')}
      </div>
    </div>
  </section>
  <section class="wrap startup-section startup-support" aria-labelledby="startup-support-title">
    <div class="startup-commitment">
      <h2 id="startup-support-title">QA support before you have revenue</h2>
      <p>The program is designed for startups with limited resources. Qualitx offers software QA with no upfront cost, with repayment once your startup starts generating revenue.</p>
      ${link(bookingUrl, 'Discuss your startup <span aria-hidden="true">↗</span>', 'booking-link')}
    </div>
    <div class="startup-benefits">
      <article><h3>Dedicated mentorship</h3><p>Get practical guidance tailored to your product, business model, and team.</p></article>
      <article><h3>Scalability</h3><p>Prepare your product to handle growing demand while maintaining performance.</p></article>
      <article><h3>Customer acquisition</h3><p>Get guidance on reaching and retaining customers as you refine your product.</p></article>
    </div>
  </section>`;
}

const legalSlugs = new Set(['privacy-policy', 'terms-and-conditions']);

function legalPage(page) {
  const sections = [];
  const introduction = [];
  for (const block of page.blocks) {
    if (block.tag === 'h3') {
      const id = block.text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      sections.push({ id, title: block.text, paragraphs: [] });
    } else if (block.tag === 'p') {
      (sections.at(-1)?.paragraphs ?? introduction).push(block.text);
    }
  }
  const title = page.slug === 'privacy-policy' ? 'Privacy Policy' : 'Terms and Conditions';
  const related = page.slug === 'privacy-policy'
    ? ['/terms-and-conditions/', 'Terms and Conditions']
    : ['/privacy-policy/', 'Privacy Policy'];
  const paragraphs = items => items.map(text => {
    const safe = esc(text);
    return `<p>${/^https:\/\/[^\s]+$/.test(text) ? link(safe, safe) : safe}</p>`;
  }).join('');

  return `<header class="legal-hero">
    <div class="wrap">
      <h1>${title}</h1>
      ${paragraphs(introduction)}
    </div>
  </header>
  <div class="wrap legal-layout">
    <nav class="legal-contents" aria-labelledby="legal-contents-title">
      <h2 id="legal-contents-title">On this page</h2>
      <ul>${sections.map(section => `<li>${link('#' + section.id, esc(section.title))}</li>`).join('')}</ul>
    </nav>
    <article class="legal-document" aria-label="${title}">
      ${sections.map(section => `<section id="${section.id}">
        <h2>${esc(section.title)}</h2>
        ${paragraphs(section.paragraphs)}
      </section>`).join('')}
      <div class="legal-related">${link(...related)}</div>
    </article>
  </div>`;
}

function inner(p){if(legalSlugs.has(p.slug))return legalPage(p);if(p.slug==='startup-support-program')return startupPage();const intro=pageIntro[p.slug]||['QUALITX',esc(p.title),''];let body='';if(p.slug==='our-domain')body=domainPage();else if(p.slug==='about-us')body=aboutPage();else if(p.slug==='services')body=serviceTiles(p);else if(p.slug==='blogs')body=`<div class="blog-grid">${blogCards()}</div>`;else if(p.slug==='contact-us')body=`<div class="contact-grid"><div>${eyebrow('A CONVERSATION, NOT A COMMITMENT')}<h2>Let’s make your<br>software better.</h2><p>Share your product, your challenges, and what’s next. We’ll take it from there.</p><a class="email-link" href="mailto:bdm@qualitxinc.com">bdm@qualitxinc.com ↗</a><div class="office"><span>FIND US</span><p>Office #603, 6th Floor<br>Siddique Trade Center<br>Lahore, Pakistan</p></div></div><form id="contact-form" class="contact-form"><label>Your name<input name="name" autocomplete="name" required placeholder="Alex Morgan"></label><label>Work email<input type="email" name="email" autocomplete="email" required placeholder="alex@company.com"></label><label>What can we help with?<select name="service"><option>Software quality assurance</option><option>Manual testing</option><option>Test automation</option><option>Quality consulting</option><option>Startup support</option></select></label><label>Tell us about your project<textarea name="message" required rows="4" placeholder="A little about your product and what you have in mind…"></textarea></label><button class="button" type="submit">Prepare your email <span>↗</span></button><p class="form-note">Opens your email app with your message ready to send.</p></form></div>`;else body=`<article class="prose">${p.blocks.filter(b=>b.tag!=='img'&&b.text!==p.title).map(b=>{const t=/^h/.test(b.tag)?'h2':'p';return `<${t}>${esc(b.text)}</${t}>`}).join('')}</article>`;return `<section class="inner-hero wrap ${p.slug==='services'?'services-hero ':''}${p.slug==='services'?'has-banner':''}">${p.slug==='services'?`<img class="inner-banner-image" src="/assets/quality-banner.png" alt="">`:''}${intro[0]?eyebrow(intro[0]):''}<h1>${intro[1]}</h1>${intro[2]?`<p>${intro[2]}</p>`:''}</section><section class="inner-body wrap${p.slug==='services'?' services-body':''}">${body}</section>`;}
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist',{recursive:true});fs.cpSync('public','dist',{recursive:true});
const bookingUrl = 'https://calendly.com/hamza-majid/30min';
const bookingLabel = 'Book A Meeting';
for(const p of pages){const isHome=p.slug==='home';const url=isHome?'/':`/${p.slug}/`;const dir=isHome?'dist':`dist/${p.slug}`;fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(`${dir}/index.html`,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#faf9f7"><title>${isHome?'Software Quality Assurance & Testing':esc(p.title)} | Qualitx</title><meta name="description" content="Independent software quality assurance, manual testing and test automation. Qualitx helps your team build confidence into every release."><link rel="canonical" href="https://qualitxinc.com${url}"><link rel="icon" href="/assets/qualitx-mark-transparent.png" type="image/png"><link rel="stylesheet" href="/style.css"><script defer src="/site.js"></script></head><body><a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="header-inner wrap"><a class="brand" href="/" aria-label="Qualitx home"><img class="brand-logo" src="/assets/qualitx-logo-transparent.png" alt="Qualitx — Where Quality Meets" width="4500" height="2963"></a><nav class="desktop" aria-label="Main navigation">${nav.map(([u,t])=>`<a ${u===url?'aria-current="page"':''} href="${u}">${t}</a>`).join('')}</nav>${link(bookingUrl,bookingLabel,'booking-link booking-header')}<button class="menu-toggle" aria-expanded="false" aria-controls="mobile-nav" aria-label="Toggle navigation"><span></span><span></span></button></div><nav id="mobile-nav" class="mobile-nav" aria-label="Mobile navigation" hidden>${[...nav,['/contact-us/','Contact us'],[bookingUrl,bookingLabel]].map(([u,t])=>`<a ${u===url?'aria-current="page"':''} href="${u}">${t}</a>`).join('')}</nav></header><main id="main">${isHome?home():inner(p)}${url===startupUrl||legalSlugs.has(p.slug)?'':`<section class="cta-section"><div class="wrap cta-inner"><div>${eyebrow('LET’S BUILD SOMETHING BETTER')}<h2>Your software deserves<br><em>exceptional quality.</em></h2><p>Let’s give your next release the confidence it deserves.</p></div>${link(bookingUrl,'Start a conversation <span>↗</span>','button button-light')}<span class="cta-spark" aria-hidden="true">✳</span></div></section>`}</main><footer class="site-footer wrap"><div class="footer-top"><div><a class="brand" href="/"><img class="brand-logo" src="/assets/qualitx-logo-transparent.png" alt="Qualitx — Where Quality Meets" width="4500" height="2963" loading="lazy"></a><p>House where quality meets.<br>Your independent software quality partner.</p></div><div><span class="footer-label">EXPLORE</span>${nav.slice(1).filter(([u])=>u!==startupUrl).map(([u,t])=>link(u,t)).join('')}</div><div><span class="footer-label">LET’S CONNECT</span><a href="mailto:bdm@qualitxinc.com">bdm@qualitxinc.com ↗</a><p>Office #603, 6th Floor<br>Siddique Trade Center<br>Lahore, Pakistan</p></div><div><span class="footer-label">BUILT FOR YOUR NEXT CHAPTER</span>${link('/startup-support-program/','Startup Support Program ↗')}<p>Start strong.<br>Build quality from day one.</p></div></div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Qualitx. All rights reserved.</span><div>${link('/privacy-policy/','Privacy policy')}${link('/terms-and-conditions/','Terms & conditions')}</div><span>Quality. Without compromise.</span></div></footer>${link(bookingUrl,bookingLabel,'booking-link booking-tab')}</body></html>`);}
fs.writeFileSync('dist/robots.txt','User-agent: *\nAllow: /\nSitemap: https://qualitxinc.com/sitemap.xml\n');fs.writeFileSync('dist/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(p=>`<url><loc>https://qualitxinc.com/${p.slug==='home'?'':p.slug+'/'}</loc></url>`).join('')}</urlset>`);console.log(`Built ${pages.length} pages.`);
