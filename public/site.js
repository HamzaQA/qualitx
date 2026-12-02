const toggle=document.querySelector('.menu-toggle');const nav=document.querySelector('#mobile-nav');
toggle?.addEventListener('click',()=>{const open=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(open));nav.hidden=!open;});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&toggle?.getAttribute('aria-expanded')==='true'){toggle.setAttribute('aria-expanded','false');nav.hidden=true;toggle.focus();}});
document.querySelector('#contact-form')?.addEventListener('submit',e=>{e.preventDefault();const data=new FormData(e.currentTarget);const subject=`Qualitx enquiry: ${data.get('service')}`;const body=`Hi Qualitx,\n\n${data.get('message')}\n\nName: ${data.get('name')}\nEmail: ${data.get('email')}`;window.location.href=`mailto:bdm@qualitxinc.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;});

// Reveal once; content remains visible when JavaScript or motion is unavailable.
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
if(!reducedMotion.matches && 'IntersectionObserver' in window){
 const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}}},{threshold:0.08});
 document.querySelectorAll('.section-heading,.service-card,.principle,.process-item,.blog-card,.editorial-image,.quote-layout,.banner-surface,.startup,.cta-inner,.page-lead,.domain-card,.about-story,.belief-card,.about-scope,.leader-card,.page-callout').forEach((el,i)=>{el.classList.add('reveal');el.style.setProperty('--reveal-delay',`${el.matches('.service-card,.process-item,.blog-card')?(i%4)*65:0}ms`);observer.observe(el);});
 reducedMotion.addEventListener('change',e=>{if(e.matches){document.querySelectorAll('.reveal').forEach(el=>el.classList.add('is-visible'));observer.disconnect();}});
}

function carouselRotation(carousel, button, region, advance, delay) {
  let playing = !reducedMotion.matches;
  let hovered = false;
  let timer;

  function schedule() {
    window.clearInterval(timer);
    if (playing && !hovered && !document.hidden) {
      timer = window.setInterval(advance, delay);
    }
  }

  function setPlaying(value) {
    playing = value;
    button.textContent = playing ? 'Pause' : 'Play';
    button.setAttribute('aria-label', playing ? 'Pause slideshow' : 'Play slideshow');
    region.setAttribute('aria-live', playing ? 'off' : 'polite');
    schedule();
  }

  button.addEventListener('click', () => setPlaying(!playing));
  carousel.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) setPlaying(false);
  });
  carousel.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = true;
    schedule();
  });
  carousel.addEventListener('pointerleave', () => {
    hovered = false;
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  reducedMotion.addEventListener('change', event => {
    if (event.matches) setPlaying(false);
  });
  setPlaying(playing);
  return () => setPlaying(false);
}

const slider=document.querySelector('.testimonial-slider');
if(slider){
 const slides=[...slider.querySelectorAll('.testimonial-slide')];
 const dots=[...slider.querySelectorAll('[data-slide]')];
 const counter=slider.querySelector('.testimonial-counter');let current=0;
 const show=index=>{current=(index+slides.length)%slides.length;slides.forEach((slide,i)=>{slide.hidden=i!==current;});dots.forEach((dot,i)=>dot.setAttribute('aria-pressed',String(i===current)));counter.textContent=`${String(current+1).padStart(2,'0')} / ${String(slides.length).padStart(2,'0')}`;};
 const pause = carouselRotation(slider, slider.querySelector('.testimonial-rotation'), slider.querySelector('.testimonial-slides'), () => show(current + 1), 9500);
 const select = index => {
   pause();
   show(index);
 };
 slider.querySelector('.testimonial-controls').hidden=false;
 slider.querySelector('.testimonial-prev').addEventListener('click',()=>select(current-1));
 slider.querySelector('.testimonial-next').addEventListener('click',()=>select(current+1));
 dots.forEach(dot=>dot.addEventListener('click',()=>select(Number(dot.dataset.slide))));
 slider.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();select(current+(e.key==='ArrowRight'?1:-1));}});
 let touchStart=null;
 slider.addEventListener('touchstart',e=>{touchStart={x:e.changedTouches[0].clientX,y:e.changedTouches[0].clientY};},{passive:true});
 slider.addEventListener('touchend',e=>{if(!touchStart)return;const dx=e.changedTouches[0].clientX-touchStart.x;const dy=e.changedTouches[0].clientY-touchStart.y;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy))select(current+(dx<0?1:-1));touchStart=null;},{passive:true});
 show(0);
}

const updateBookingPosition = () => {
  document.documentElement.classList.toggle('has-scrolled', window.scrollY > 50);
};
window.addEventListener('scroll', updateBookingPosition, { passive: true });
updateBookingPosition();

const heroCarousel = document.querySelector('.hero-carousel');
if (heroCarousel) {
  const hero = heroCarousel.closest('.hero');
  const slides = [...heroCarousel.querySelectorAll('.hero-slide')];
  const headlines = hero.querySelectorAll('.hero-copy h1 > span');
  const descriptions = hero.querySelectorAll('.hero-description.hero-variants > span');
  const controls = heroCarousel.querySelector('.hero-slide-controls');
  const rotation = controls.querySelector('.hero-rotation');
  const slideRegion = heroCarousel.querySelector('.hero-slides');
  let activeSlide = 0;
  function showSlide(step) {
    slides[activeSlide].hidden = true;
    headlines[activeSlide].setAttribute('aria-hidden', 'true');
    descriptions[activeSlide].setAttribute('aria-hidden', 'true');
    activeSlide = (activeSlide + step + slides.length) % slides.length;
    slides[activeSlide].hidden = false;
    headlines[activeSlide].setAttribute('aria-hidden', 'false');
    descriptions[activeSlide].setAttribute('aria-hidden', 'false');
  }

  const pause = carouselRotation(heroCarousel, rotation, slideRegion, () => showSlide(1), 6500);
  controls.querySelectorAll('[data-hero-step]').forEach(button => {
    button.addEventListener('click', () => {
      pause();
      showSlide(Number(button.dataset.heroStep));
    });
  });
  controls.hidden = false;
}
