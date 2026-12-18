// ── Dropdown ──────────────────────────────────────────
const moreBtn = document.getElementById('moreBtn');
const dropdown = document.getElementById('dropdown');

if (moreBtn && dropdown) {
  moreBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = dropdown.classList.toggle('open');
    moreBtn.classList.toggle('open', open);
  });
  document.addEventListener('click', () => {
    dropdown.classList.remove('open');
    moreBtn.classList.remove('open');
  });
  dropdown.addEventListener('click', e => e.stopPropagation());
}

// ── Mobile menu ───────────────────────────────────────
const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

if (hamburger && mobileMenu) {
  function closeMenu() {
    mobileMenu.classList.add('closing');
    hamburger.classList.remove('open');
    mobileMenu.addEventListener('animationend', () => {
      mobileMenu.classList.remove('open', 'closing');
    }, { once: true });
  }

  hamburger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (mobileMenu.classList.contains('open')) {
      closeMenu();
    } else {
      mobileMenu.classList.add('open');
      hamburger.classList.add('open');
    }
  });

  document.addEventListener('click', (e) => {
    if (mobileMenu.classList.contains('open') && !mobileMenu.contains(e.target)) {
      closeMenu();
    }
  });

  mobileMenu.addEventListener('click', e => e.stopPropagation());
}

// ── Carousel ──────────────────────────────────────────
const track = document.getElementById('track');
const paginationEl = document.getElementById('pagination');
const progressBar = document.getElementById('progress');

if (track && paginationEl && progressBar) {
  const fallbackBgValue = (() => {
    const existing = track.querySelector('.carousel-slide .slide-bg')?.style?.backgroundImage;
    if (existing) return existing; // usually already contains url(...)
    // Absolute fallback (only used if Firestore has no bgImage + DOM has no slides).
    return "url('assets/images/custom_pc_showcase.png')";
  })();

  function createSlideMarkup(product, slide) {
    const name = product?.name || '';
    const shortName = name.replace(/^GBZ\s+/i, '') || product?.id || '';

    const bgValue = slide?.bgImage
      ? `url('${window.cldOpt ? window.cldOpt(slide.bgImage, 1600) : slide.bgImage}')`
      : fallbackBgValue;

    const seriesTag = slide?.tag || '';

    return `
      <div class="carousel-slide">
        <div class="slide-bg" style="background-image: ${bgValue}"></div>
        <div class="slide-overlay"></div>
        <div class="slide-content">
          <div class="slide-content-inner">
            <span class="slide-tag">${seriesTag}</span>
            <h2 class="slide-name">GBZ<br><span>${shortName}</span></h2>
            <p class="slide-desc">${product?.description || ''}</p>
            <div class="slide-specs">
              <div class="spec-item">
                <span class="spec-label">CPU</span>
                <span class="spec-val">${product?.cpu || ''}</span>
              </div>
              <div class="spec-item">
                <span class="spec-label">GPU</span>
                <span class="spec-val">${product?.gpu || ''}</span>
              </div>
              <div class="spec-item">
                <span class="spec-label">RAM</span>
                <span class="spec-val">${product?.ram || ''}</span>
              </div>
            </div>
            <a href="prebuilts/product/?id=${product?.id}" class="slide-cta">
              View PC
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    `;
  }

  async function maybeRenderHomepageCarouselFromFirestore() {
    if (!window.sysApi || !window.sysApi.db) return false;
    try {
      const settingsSnap = await window.sysApi.db.collection('settings').doc('homepageCarousel').get();
      if (!settingsSnap.exists) return false;

      const data = settingsSnap.data() || {};
      const slides = Array.isArray(data.slides) ? data.slides : [];
      const enabledSlides = slides
        .filter(s => s && s.enabled)
        .sort((a, b) => (Number(a.order || 0) - Number(b.order || 0)));

      if (!enabledSlides.length) return false;

      const uniqueProductIds = [...new Set(enabledSlides.map(s => s.productId).filter(Boolean))];
      const productSnaps = await Promise.all(
        uniqueProductIds.map(pid => window.sysApi.db.collection('prebuilts').doc(pid).get())
      );

      const productById = {};
      productSnaps.forEach(snap => {
        if (snap.exists) {
          const d = snap.data() || {};
          productById[snap.id] = { id: snap.id, ...d };
        }
      });

      const slidesToRender = enabledSlides
        .map(s => {
          const product = productById[s.productId];
          if (!product) return null;
          return { product, slide: s };
        })
        .filter(Boolean);

      if (!slidesToRender.length) return false;

      track.innerHTML = '';
      track.innerHTML = slidesToRender.map(x => createSlideMarkup(x.product, x.slide)).join('');
      return true;
    } catch (err) {
      console.error('System error (C-101)');
      return false;
    }
  }

  function initCarousel() {
    const slides = track.querySelectorAll('.carousel-slide');
    const TOTAL = slides.length;
    if (!TOTAL) return;

    // Reset any existing dots (defensive).
    paginationEl.innerHTML = '';

    const INTERVAL = 5000;
    let current = 0;
    let autoTimer = null;
    let isTransitioning = false;

    // Dots
    slides.forEach((_, i) => {
      const dot = document.createElement('button');
      dot.className = 'page-dot' + (i === 0 ? ' active' : '');
      dot.setAttribute('aria-label', 'Slide ' + (i + 1));
      dot.addEventListener('click', () => {
        if (current === i) return;
        goTo(i);
      });
      paginationEl.appendChild(dot);
    });

    function updateDots() {
      paginationEl.querySelectorAll('.page-dot').forEach((d, i) => {
        d.classList.toggle('active', i === current);
      });
    }

    function startProgress() {
      progressBar.style.transition = 'none';
      progressBar.style.width = '0%';
      void progressBar.offsetWidth; // force reflow
      progressBar.style.transition = 'width ' + INTERVAL + 'ms linear';
      progressBar.style.width = '100%';
    }

    function stopAutoPlay() {
      if (autoTimer) {
        clearTimeout(autoTimer);
        autoTimer = null;
      }
      // Stop progress bar exactly where it is
      progressBar.style.transition = 'none';
    }

    function resetAutoPlay() {
      stopAutoPlay();
      startProgress();
      autoTimer = setTimeout(advance, INTERVAL);
    }

    function advance() {
      goTo(current + 1);
    }

    function goTo(index) {
      if (isTransitioning) return;
      isTransitioning = true;

      current = (index + TOTAL) % TOTAL;
      track.style.transform = 'translate3d(-' + (current * 100) + '%, 0, 0)';
      updateDots();
      resetAutoPlay();

      // prevent rapid clicking glitches by matching CSS track transition (0.65s)
      setTimeout(() => { isTransitioning = false; }, 650);
    }

    // Arrows
    const prevBtn = document.getElementById('prevBtn');
    const nextBtn = document.getElementById('nextBtn');
    if (prevBtn) prevBtn.addEventListener('click', () => goTo(current - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goTo(current + 1));

    // Pause on hover
    const carouselSection = document.getElementById('carousel');
    if (carouselSection) {
      carouselSection.addEventListener('mouseenter', stopAutoPlay);
      carouselSection.addEventListener('mouseleave', resetAutoPlay);

      // Gestures
      let touchX = null;
      carouselSection.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
      carouselSection.addEventListener('touchend', e => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 50) goTo(dx < 0 ? current + 1 : current - 1);
        touchX = null;
      });
    }

    // Init
    resetAutoPlay();
  }

  (async () => {
    await maybeRenderHomepageCarouselFromFirestore();
    initCarousel();
  })();
}

// ── Prebuilts drag to scroll ───────────────────────────
const pbWrapper = document.querySelector('.pb-track-wrapper');
if (pbWrapper) {
  let isDown = false;
  let startX;
  let scrollLeft;
  let hasDragged = false;

  pbWrapper.addEventListener('mousedown', (e) => {
    isDown = true;
    hasDragged = false;
    pbWrapper.classList.add('active');
    startX = e.pageX - pbWrapper.offsetLeft;
    scrollLeft = pbWrapper.scrollLeft;
  });

  pbWrapper.addEventListener('mouseleave', () => {
    isDown = false;
    pbWrapper.classList.remove('active');
  });

  pbWrapper.addEventListener('mouseup', () => {
    isDown = false;
    pbWrapper.classList.remove('active');
  });

  pbWrapper.addEventListener('mousemove', (e) => {
    if (!isDown) return;

    const x = e.pageX - pbWrapper.offsetLeft;
    const walk = (x - startX) * 2; // scroll-fast multiplier

    // Check if we've actually moved enough to be a "drag"
    if (Math.abs(walk) > 5) {
      hasDragged = true;
    }

    e.preventDefault();
    pbWrapper.scrollLeft = scrollLeft - walk;
  });

  // Prevent clicks if we were dragging
  pbWrapper.addEventListener('click', (e) => {
    if (hasDragged) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true); // Use capture phase to catch before cards
}

// ── Prebuilt Teaser (Loading from JSON) ───────────────
const teaserTrack = document.getElementById('pbTeaserTrack');
if (teaserTrack) {
  // Inject skeleton cards immediately
  const SKELETON_COUNT = 5;
  teaserTrack.innerHTML = Array.from({ length: SKELETON_COUNT }).map(() => `
    <div class="pb-card pb-card-skeleton">
      <div class="pb-card-img skeleton-block"></div>
      <div class="pb-card-body">
        <div class="skeleton-line skeleton-title"></div>
        <div class="skeleton-line skeleton-spec"></div>
        <div class="skeleton-line skeleton-spec short"></div>
        <div class="pb-card-footer">
          <div class="skeleton-line skeleton-price"></div>
          <div class="skeleton-line skeleton-btn"></div>
        </div>
      </div>
    </div>
  `).join('');

  async function loadTeaserItems() {
    // Wait for Firestore to be ready (important on mobile where JS can be slower)
    let retries = 0;
    const maxRetries = 10;
    while (!(window.sysApi && window.sysApi.db) && retries < maxRetries) {
      await new Promise(resolve => setTimeout(resolve, 300));
      retries++;
    }

    if (!window.sysApi || !window.sysApi.db) {
      throw new Error('Firestore not initialized after waiting');
    }

    // Always use Firestore - never fall back to products.json (stale prices)
    const snap = await window.sysApi.db.collection('prebuilts').where('featured', '==', true).get();
    return snap.docs
      .map(doc => {
        const d = doc.data() || {};
        return {
          id: d.id || doc.id,
          ...d,
          price: Number(d.price || 0),
          order: Number(d.order || 0)
        };
      })
      .sort((a, b) => a.order - b.order)
      .slice(0, 20);
  }

  loadTeaserItems()
    .then(teaserItems => {
      teaserTrack.innerHTML = '';

      if (teaserItems.length === 0) {
        teaserTrack.innerHTML = '<p class="pb-teaser-empty">No featured builds available right now.</p>';
        return;
      }

      teaserItems.forEach((p, i) => {
        const card = document.createElement('div');
        card.className = 'pb-card';
        card.style.animationDelay = `${i * 0.1}s`;

        let imgSrc = p.image || `./assets/images/prebuiltph3.webp`;
        if (imgSrc.startsWith('../assets/')) {
            imgSrc = imgSrc.replace('../assets/', '/assets/');
        }
        imgSrc = window.cldOpt ? window.cldOpt(imgSrc, 600) : imgSrc;

        const seriesClass = {
          gaming: 'gaming',
          creatorx: 'creatorx',
          workstation: 'workstation'
        }[p.series] || 'gaming';

        card.innerHTML = `
          <div class="pb-card-img">
            <img src="${imgSrc}" alt="${p.name}">
            <span class="pb-series-tag ${seriesClass}">${p.tag}</span>
            ${p.badge ? `<span class="pb-badge-tag">${p.badge}</span>` : ''}
          </div>
          <div class="pb-card-body">
            <div class="pb-card-name">GBZ <span>${p.name.replace('GBZ ', '')}</span></div>
            <div class="pb-card-specs">
              <span><i data-lucide="cpu"></i> ${p.cpu}</span>
              <span><i data-lucide="monitor"></i> ${p.gpu}</span>
            </div>
            <div class="pb-card-footer">
              <div class="pb-price">₹${p.price.toLocaleString('en-IN')}</div>
              <a href="prebuilts/product/?id=${p.id}" class="pb-card-btn">
                View Build
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </a>
            </div>
          </div>
        `;
        teaserTrack.appendChild(card);
      });

      if (window.lucide) lucide.createIcons();
    })
    .catch(err => {
      console.error('System error (T-102)');
      teaserTrack.innerHTML = '<p class="pb-teaser-empty">Could not load builds. Please try again later.</p>';
    });
}

// ── Cart System & WhatsApp Checkout ────────────────────
const CART_VERSION = 2; // bump when cart schema changes

function loadCart() {
  try {
    const raw = JSON.parse(localStorage.getItem('gbz_cart'));
    // If version doesn't match or data is in old format, reset it
    if (!raw || !raw.version || raw.version < CART_VERSION) {
      localStorage.removeItem('gbz_cart');
      return [];
    }
    return raw.items || [];
  } catch (e) {
    localStorage.removeItem('gbz_cart');
    return [];
  }
}

const cartState = loadCart();
const cartBadgeEls = document.querySelectorAll('.cart-badge');

function saveCart() {
  localStorage.setItem('gbz_cart', JSON.stringify({ version: CART_VERSION, items: cartState }));
  updateCartUI();
}

function updateCartUI() {
  // Badges update
  const total = cartState.length;
  cartBadgeEls.forEach(b => {
    b.textContent = total;
    b.style.display = total > 0 ? 'flex' : 'none';
  });

  const list = document.getElementById('cartItemsList');
  if (!list) return;

  list.innerHTML = '';
  let grandTotal = 0;

  if (cartState.length === 0) {
    list.innerHTML = '<div class="cart-empty" style="text-align:center; padding: 2rem; color: var(--muted); font-size:0.9rem;">Your cart is empty.</div>';
  } else {
    cartState.forEach((item, idx) => {
      grandTotal += item.totalPrice;
      const itemDiv = document.createElement('div');
      itemDiv.className = 'mini-cart-item';

      let pLink = '#';
      if (item.id) {
        const path = window.location.pathname;
        const isProductPage = path.includes('/product/');
        const isSubPage = path.includes('/cart/') || path.includes('/prebuilts/') || path.includes('/custom-build/') || path.includes('/about/') || path.includes('/help/') || path.includes('/service/');
        
        if (isProductPage) {
          pLink = `../?id=${item.id}`; // From prebuilts/product/ up to prebuilts/product/?id=... wait, no.
          // If we are on prebuilts/product/index.html, and we want to go to another product,
          // we just need ?id=... (since we stay in the same folder).
          pLink = `?id=${item.id}`;
        } else if (isSubPage) {
          pLink = `../prebuilts/product/?id=${item.id}`;
        } else {
          pLink = `prebuilts/product/?id=${item.id}`;
        }
      }

      let addonsHtml = '';
      if (item.addons && item.addons.length) {
        addonsHtml = `<div style="font-size: 0.7rem; color: var(--muted); margin-top: 0.15rem; line-height: 1.2;">+ ${item.addons.join('<br>+ ')}</div>`;
      }

      const imgHtml = item.image ? `<img src="${item.image}" alt="${item.name}" style="width: 60px; height: 60px; border-radius: 6px; object-fit: cover; border: 1px solid var(--border);">` : `<div style="width: 60px; height: 60px; background: var(--surface2); border-radius: 6px; border:1px solid var(--border);"></div>`;

      itemDiv.innerHTML = `
                ${imgHtml}
                <div style="flex: 1; min-width: 0;">
                    <a href="${pLink}" style="font-family: 'DM Sans', sans-serif; font-size: 0.85rem; font-weight: 700; color: var(--text); text-decoration: none; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: color 0.2s;" onmouseover="this.style.color='var(--accent)'" onmouseout="this.style.color='var(--text)'">${item.name}</a>
                    <div style="font-family: 'DM Sans', sans-serif; color: var(--accent); font-weight: 700; font-size: 0.85rem; margin-top: 2px;">₹${item.totalPrice.toLocaleString('en-IN')}</div>
                    ${addonsHtml}
                </div>
                <button onclick="window.removeFromCart(${idx})" style="background: transparent; border: none; color: #ff3c5f; cursor: pointer; padding: 0.2rem; opacity: 0.6; transition: 0.2s;" onmouseover="this.style.opacity=1" onmouseout="this.style.opacity=0.6"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18m-2 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2m-6 3v8m4-8v8"/></svg></button>
            `;
      list.appendChild(itemDiv);
    });
  }

  const priceEl = document.getElementById('cartTotalPrice');
  if (priceEl) priceEl.textContent = `₹${grandTotal.toLocaleString('en-IN')}`;
}

window.removeFromCart = function (index) {
  cartState.splice(index, 1);
  saveCart();
};

window.addToCart = function (name, base, total, addons, id = null, image = null) {
  cartState.push({ name, basePrice: base, totalPrice: total, addons, id, image });
  saveCart();
  window.toggleCart(true);
};

window.toggleCart = function (forceOpen = null) {
  let cartWrap = document.getElementById('globalCartWrap');
  if (cartWrap) {
    if (forceOpen === true) cartWrap.classList.add('open');
    else if (forceOpen === false) cartWrap.classList.remove('open');
    else cartWrap.classList.toggle('open');
    updateCartUI();
  }
};

window.checkoutCart = function () {
  if (cartState.length === 0) return;
  let text = "Hi GeekBoZ! I'd like to place an order from my cart:%0A%0A";
  let gt = 0;
  cartState.forEach((item, i) => {
    gt += item.totalPrice;
    text += `*${i + 1}. ${item.name}* (Base: ₹${item.basePrice.toLocaleString('en-IN')})%0A`;
    if (item.addons && item.addons.length) {
      item.addons.forEach(a => text += `   + ${a}%0A`);
    }
    text += `   Subtotal: ₹${item.totalPrice.toLocaleString('en-IN')}%0A%0A`;
  });
  text += `*Grand Total: ₹${gt.toLocaleString('en-IN')}*%0A%0A`;
  text += "Please confirm my order details and share payment info.";
  window.open(`https://wa.me/919567776571?text=${text}`, '_blank');
};

window.goToCartPage = function () {
  const p = window.location.pathname;
  if (p.includes('/product/')) {
    window.location.href = '../../cart/';
  } else if (p.includes('/prebuilts/') || p.includes('/custom-build/') || p.includes('/about/') || p.includes('/help/') || p.includes('/legal/') || p.includes('/service/')) {
    window.location.href = '../cart/';
  } else {
    window.location.href = './cart/';
  }
};

document.addEventListener('DOMContentLoaded', () => {
  // Inject UI globally
  if (!document.getElementById('globalCartWrap')) {
    const wrap = document.createElement('div');
    wrap.id = 'globalCartWrap';
    wrap.innerHTML = `
            <div class="cart-overlay" onclick="window.toggleCart(false)" style="position: fixed; inset: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(4px); z-index: 9998; opacity: 0; pointer-events: none; transition: opacity 0.3s;"></div>
            <div class="cart-panel" style="position: fixed; top: 0; right: 0; width: 100%; max-width: 400px; height: 100vh; background: var(--surface); border-left: 1px solid var(--border); box-shadow: -10px 0 40px rgba(0,0,0,0.5); z-index: 9999; transform: translateX(100%); transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1); display: flex; flex-direction: column;">
                <div style="padding: 1.5rem; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center;">
                    <h2 style="font-family: 'Oxanium', sans-serif; font-size: 1.25rem;">Your Cart</h2>
                    <button onclick="window.toggleCart(false)" style="background:transparent; border:none; color: var(--text); cursor: pointer;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                </div>
                <div id="cartItemsList" style="flex: 1; overflow-y: auto; padding: 1.5rem;"></div>
                <div style="padding: 1.5rem; border-top: 1px solid var(--border); background: var(--surface2);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem;">
                        <span style="font-size: 1rem; color: var(--muted); font-family: 'DM Sans', sans-serif;">Grand Total</span>
                        <span id="cartTotalPrice" style="font-size: 1.5rem; font-family: 'Oxanium', sans-serif; font-weight: 800; color: var(--accent);">₹0</span>
                    </div>
                    <button onclick="window.checkoutCart()" style="width: 100%; padding: 1rem; border-radius: 8px; background: var(--accent); color: #000; font-family: 'DM Sans', sans-serif; font-weight: 700; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 0.5rem; transition: transform 0.2s;">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"></path><path d="M22 2L15 22L11 13 2 9L22 2Z"></path></svg> Complete via WhatsApp
                    </button>
                    <button onclick="window.goToCartPage()" style="display:block; width:100%; text-align:center; background:none; border:none; margin-top:1rem; color:var(--muted); text-decoration:underline; font-size:0.85rem; cursor:pointer;" onmouseover="this.style.color='var(--accent)'" onmouseout="this.style.color='var(--muted)'">
                        View Full Cart Page
                    </button>
                </div>
            </div>
            <style>
                #globalCartWrap.open .cart-overlay { opacity: 1; pointer-events: auto; }
                #globalCartWrap.open .cart-panel { transform: translateX(0); }

                /* ── Mini Cart Items in side panel ── */
                .mini-cart-item {
                    background: var(--surface2);
                    padding: 0.75rem;
                    border-radius: 8px;
                    margin-bottom: 0.75rem;
                    border: 1px solid var(--border);
                    display: flex;
                    gap: 0.75rem;
                    align-items: flex-start;
                    transition: border-color 0.2s;
                }
                .mini-cart-item:hover { border-color: var(--accent); }
            </style>
        `;
    document.body.appendChild(wrap);
  }

  document.querySelectorAll('.cart-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      // If it's a link (<a> tag), let it navigate naturally.
      // If it's a <button>, open the side panel.
      if (btn.tagName === 'BUTTON') {
        e.preventDefault();
        window.toggleCart(true);
      }
    });
  });

  // ── Copyright Year ────────────────────────────────────
  const yearEl = document.getElementById('currentYear');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  // ── WhatsApp Widget Injection ─────────────────────────
  if (!document.getElementById('whatsapp-widget')) {
    const waWidget = document.createElement('a');
    waWidget.id = 'whatsapp-widget';
    waWidget.className = 'whatsapp-widget';
    waWidget.href = 'https://wa.me/919567776571';
    waWidget.target = '_blank';
    waWidget.rel = 'noopener noreferrer';
    waWidget.setAttribute('aria-label', 'Chat with us on WhatsApp');
    waWidget.innerHTML = `
      <div class="whatsapp-label">
        <span>Online</span>
        Chat with us
      </div>
      <div class="whatsapp-icon-wrap">
        <svg viewBox="0 0 24 24" fill="white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.72.94 3.659 1.437 5.634 1.437h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </div>
    `;

    document.body.appendChild(waWidget);
  }


  // ── Event Popup Injection ─────────────────────────────
  async function checkEventPopup() {
    if (!window.sysApi || !window.sysApi.db) return;
    try {
      // Get the most recent enabled event
      const snap = await window.sysApi.db.collection('events')
        .where('enabled', '==', true)
        .orderBy('updatedAt', 'desc')
        .limit(1)
        .get();

      if (snap.empty) return;
      const event = snap.docs[0].data();
      const eventId = snap.docs[0].id;

      // Check if already seen in this session
      if (sessionStorage.getItem('gbz_event_seen_' + eventId)) return;

      // Inject HTML
      const backdrop = document.createElement('div');
      backdrop.className = 'event-backdrop';
      backdrop.innerHTML = `
        <div class="event-modal">
          <button class="event-close" id="closeEvent">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
          ${event.image ? `<img src="${window.cldOpt ? window.cldOpt(event.image, 800) : event.image}" class="event-image" alt="${event.title}">` : ''}
          <div class="event-body">
            <div class="event-status">Live Event</div>
            <h2 class="event-title">${event.title}</h2>
            ${event.date ? `<div class="event-schedule"><i data-lucide="calendar" style="width:14px"></i> ${event.date}</div>` : ''}
            <p class="event-desc">${event.desc || ''}</p>
            ${event.btnUrl ? `<a href="${event.btnUrl}" class="event-cta" target="_blank" rel="noopener">${event.btnText || 'Learn More'}</a>` : ''}
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);
      if (window.lucide) lucide.createIcons();

      // Show after short delay
      setTimeout(() => backdrop.classList.add('open'), 1500);

      const closeBtn = backdrop.querySelector('#closeEvent');
      closeBtn.onclick = () => {
        backdrop.classList.remove('open');
        sessionStorage.setItem('gbz_event_seen_' + eventId, 'true');
        setTimeout(() => backdrop.remove(), 500);
      };

      // Close on backdrop click
      backdrop.onclick = (e) => {
        if (e.target === backdrop) closeBtn.onclick();
      };
    } catch (err) {
      console.error('System error (E-103)');
    }
  }

  checkEventPopup();

  updateCartUI();
});
// ── Christmas theme ───────────────────────────────────
// Set CHRISTMAS_THEME to false to remove all the decorations.
(function () {
  const CHRISTMAS_THEME = true;
  if (!CHRISTMAS_THEME) return;

  // Santa hat on the navbar logo
  // Velvet cone with folds, and fur trim and pompom built from overlapping tufts
  const tufts = (points) => points.map(([x, y, r]) =>
    "<circle cx='" + x + "' cy='" + y + "' r='" + r + "' fill='url(#fur)'/>").join('');
  const trim = Array.from({ length: 10 }, (_, i) => [12 + i * 4.45, 44 + (i % 2 ? 0.6 : -0.6), 5.2]);
  const pompom = [[9, 25, 5.5], [5, 22, 3], [11, 20, 3], [14, 25, 3], [12, 29, 3], [6, 29, 3], [4, 25, 3]];
  const hat = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 66 52'>" +
    "<defs>" +
    "<linearGradient id='velvet' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#ff5565'/>" +
    "<stop offset='.5' stop-color='#d81f34'/><stop offset='1' stop-color='#8c0c1f'/></linearGradient>" +
    "<radialGradient id='fur' cx='.35' cy='.3' r='.8'><stop offset='0' stop-color='#fff'/>" +
    "<stop offset='.65' stop-color='#f1f3f8'/><stop offset='1' stop-color='#b9c1d1'/></radialGradient>" +
    "</defs>" +
    // cone, with the tip folding over to the left
    "<path d='M51 44C49 23 41 6 29 5C18 5 9 11 6 22L13 23C15 19 18 17 21 18C17 26 14 35 13 44Z' fill='url(#velvet)'/>" +
    // folds in shadow and a soft highlight
    "<path d='M21 18C20 27 18 36 17 43C22 35 24 26 27 17ZM29 5C20 7 13 12 11 19C16 14 22 11 31 11Z' fill='#7a0718' opacity='.55'/>" +
    "<path d='M46 38C44 25 39 15 31 10C36 19 39 28 40 39Z' fill='#fff' opacity='.28'/>" +
    tufts(trim) + tufts(pompom) +
    // fur flecks
    "<path d='M14 44l2 2M23 41l1 3M32 43l2-2M41 41l1 3M49 44l2-1M7 24l2 2M11 26l1-2' " +
    "stroke='#aab3c6' stroke-width='.9' stroke-linecap='round'/></svg>";
  const style = document.createElement('style');
  style.textContent =
    '.nav-logo{position:relative}' +
    '.nav-logo::after{content:"";position:absolute;width:28px;height:23px;top:-15px;left:-5px;transform-origin:14px 20px;' +
    'transform:rotate(-27deg);pointer-events:none;' +
    'background:url("data:image/svg+xml,' + encodeURIComponent(hat) + '") center/contain no-repeat}' +
    '.snow-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3}';
  document.head.appendChild(style);

  const svgUrl = (svg) => 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  const addDecoration = (parent, className, css) => {
    const el = document.createElement('div');
    el.className = className;
    el.setAttribute('aria-hidden', 'true');
    if (css) el.style.cssText = css;
    parent.appendChild(el);
  };

  // String lights under the navbar: two sets of bulbs that twinkle in turn
  const lights = (bulbs, wire) => svgUrl(
    "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='26'>" +
    (wire ? "<path d='M0 3Q40 13 80 3T160 3' fill='none' stroke='#3d5a45' stroke-width='1.5'/>" : '') +
    bulbs.map(([x, y, colour]) =>
      "<rect x='" + (x - 2.5) + "' y='" + y + "' width='5' height='4' fill='#3d5a45'/>" +
      "<ellipse cx='" + x + "' cy='" + (y + 9) + "' rx='4' ry='6' fill='" + colour + "'/>").join('') +
    '</svg>');

  // Kerala Christmas star lantern
  const star = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>" +
    "<path d='M50 2L62 36L98 38L70 60L80 95L50 75L20 95L30 60L2 38L38 36Z' fill='#ffc94d' stroke='#e0243a' stroke-width='4' stroke-linejoin='round'/>" +
    "<path d='M50 2V75M98 38L30 60M80 95L38 36M20 95L62 36M2 38L70 60' stroke='#e0243a' stroke-width='1.5' opacity='.6'/>" +
    "<circle cx='50' cy='52' r='11' fill='#fff3c4'/></svg>");

  style.textContent +=
    '.xmas-lights{position:fixed;top:calc(var(--nav-h) - 4px);left:0;right:0;height:26px;pointer-events:none;z-index:998}' +
    '.xmas-lights::before,.xmas-lights::after{content:"";position:absolute;inset:0;background-repeat:repeat-x;animation:xmas-twinkle 1.6s ease-in-out infinite alternate}' +
    '.xmas-lights::before{background-image:' + lights([[20, 7, '#ff3c5f'], [100, 7, '#ffd27a']], true) + '}' +
    '.xmas-lights::after{background-image:' + lights([[60, 2, '#A4F93F'], [140, 2, '#5ec8ff']], false) + ';animation-delay:-1.6s}' +
    '@keyframes xmas-twinkle{from{opacity:1}to{opacity:.35}}' +
    '.carousel-section,.nv-hero{margin-top:calc(var(--nav-h) + 22px)}' + // room for the lights
    '.xmas-star{position:absolute;top:0;width:var(--size);z-index:4;pointer-events:none;transform-origin:top center;animation:xmas-sway 4s ease-in-out infinite alternate}' +
    '.xmas-star::before{content:"";display:block;width:1px;height:var(--string);margin:0 auto;background:rgba(255,255,255,.35)}' +
    '.xmas-star::after{content:"";display:block;height:var(--size);background:' + star + ' center/contain no-repeat;filter:drop-shadow(0 0 10px rgba(255,201,77,.8))}' +
    '@keyframes xmas-sway{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}' +
    '@media(max-width:768px){.xmas-star{scale:.7}.xmas-star-left{display:none}}' +
    '@media(prefers-reduced-motion:reduce){.xmas-lights::before,.xmas-lights::after,.xmas-star{animation:none}}';

  addDecoration(document.body, 'xmas-lights');
  document.querySelectorAll('.carousel-section, .nv-hero').forEach((hero) => {
    addDecoration(hero, 'xmas-star xmas-star-left', 'left:2%;--size:38px;--string:44px');
    addDecoration(hero, 'xmas-star', 'right:12%;--size:34px;--string:36px');
    addDecoration(hero, 'xmas-star', 'right:4%;--size:52px;--string:70px;animation-delay:-2s');
  });

  // Below the homepage hero: pine garland, hanging baubles and snow caps
  // Seeded random, so the artwork is the same on every visit
  let seed = 7;
  const rand = (min, max) => min + (seed = (seed * 16807) % 2147483647) / 2147483647 * (max - min);
  const swag = (x) => 9 + 44 * (x / 220) * (1 - x / 220);

  // Thousands of short needles in three greens, dark ones at the back
  const needleLayer = (colour, count, spread, width) => {
    let d = '';
    for (let i = 0; i < count; i++) {
      const x = rand(0, 220), y = swag(x) + rand(-spread, spread);
      const angle = rand(0.25, 1.2) * (rand(0, 1) < 0.5 ? 1 : -1) + (rand(0, 1) < 0.25 ? Math.PI : 0);
      const length = rand(6, 12), dx = Math.cos(angle) * length, dy = Math.sin(angle) * length;
      // repeat strokes that cross a tile edge, so the joins do not show
      [-220, 0, 220].forEach((shift) => {
        if (x + shift > -14 && x + shift < 234) d += 'M' + (x + shift).toFixed(1) + ' ' + y.toFixed(1) + 'l' + dx.toFixed(1) + ' ' + dy.toFixed(1);
      });
    }
    return "<path d='" + d + "' stroke='" + colour + "' stroke-width='" + width + "' stroke-linecap='round'/>";
  };
  const berry = (x, y, r) => "<circle cx='" + x + "' cy='" + y + "' r='" + r + "' fill='url(#b)'/>";
  const garland = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='220' height='44'>" +
    "<defs><radialGradient id='b' cx='.35' cy='.3' r='.75'><stop offset='0' stop-color='#ff8a94'/>" +
    "<stop offset='.5' stop-color='#d81f34'/><stop offset='1' stop-color='#6d0715'/></radialGradient></defs>" +
    needleLayer('#0f3d24', 190, 7, 1.8) + needleLayer('#1f6b3a', 170, 5, 1.3) + needleLayer('#4f9a5c', 80, 3.5, 0.9) +
    berry(104, 22, 5) + berry(113, 18, 4) + berry(112, 26, 3.5) + berry(36, 15, 3) + berry(184, 15, 3) +
    '</svg>');
  const bauble = (light, dark) => svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 46'>" +
    "<defs><radialGradient id='g' cx='.35' cy='.3' r='.75'><stop offset='0' stop-color='" + light + "'/>" +
    "<stop offset='1' stop-color='" + dark + "'/></radialGradient></defs>" +
    "<rect x='15' y='0' width='10' height='8' rx='2' fill='#c9a24b'/><circle cx='20' cy='26' r='19' fill='url(#g)'/>" +
    "<ellipse cx='13' cy='18' rx='5' ry='3' fill='#fff' opacity='.45' transform='rotate(-35 13 18)'/></svg>");
  // Lumpy snow with a shaded underside and a few loose grains
  const drift = 'M0 7C6 3 16 2 26 4S42 8 54 5S76 0 90 3S108 8 120 6S140 2 148 4S156 8 160 7V12' +
    'C154 11 150 15 142 14S132 10 122 11S108 17 96 15S86 10 74 11S58 14 48 13S34 17 24 14S6 12 0 12Z';
  const snowCap = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='20'>" +
    "<defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='17' gradientUnits='userSpaceOnUse'>" +
    "<stop offset='0' stop-color='#fff'/><stop offset='.55' stop-color='#e8eef9'/><stop offset='1' stop-color='#9fb0cc'/>" +
    "</linearGradient></defs>" +
    "<path d='" + drift + "' transform='translate(0 2.5)' fill='#000' opacity='.3'/>" +
    "<path d='" + drift + "' fill='url(#s)'/>" +
    "<path d='M12 7q10-3 20-1M66 5q12-4 22-1M122 8q9-3 20-3' stroke='#fff' stroke-width='2' fill='none' stroke-linecap='round'/>" +
    "<g fill='#dfe7f5'><circle cx='44' cy='17' r='1'/><circle cx='104' cy='18' r='1.3'/><circle cx='142' cy='15' r='.8'/></g></svg>");

  // Faint pattern of small Christmas shapes, each placed as [shape, x, y]
  const shapes = {
    flake: 'M0-6V6M-5-3L5 3M-5 3L5-3',
    tree: 'M0-7L-5 1H-2L-6 6H6L2 1H5ZM0 6V8',
    star: 'M0-6L1.8-2 6-1.8 3 1.2 4 5.5 0 3-4 5.5-3 1.2-6-1.8-1.8-2Z',
    gift: 'M-5-2H5V6H-5ZM-6-2H6M0-2V6M0-2C-5-8-6-1 0-2C6-1 5-8 0-2',
    bauble: 'M0-3a5 5 0 1 0 .1 0ZM-1.5-5h3v2h-3zM0-5v-3',
    cane: 'M2 7V-3a3 3 0 0 0-6 0',
    bell: 'M-6 4H6C3 2 5-6 0-6S-3 2-6 4ZM-1 6h2'
  };
  const placed = [['flake', 14, 14], ['tree', 48, 22], ['gift', 86, 12], ['star', 112, 40],
    ['bauble', 20, 52], ['cane', 66, 54], ['bell', 96, 74], ['flake', 46, 84],
    ['star', 12, 100], ['gift', 72, 104], ['tree', 110, 108]];
  const pattern = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'>" +
    "<g fill='none' stroke='#cfe0ff' stroke-width='.9' stroke-linecap='round' stroke-linejoin='round' opacity='.06'>" +
    placed.map(([name, x, y]) => "<path transform='translate(" + x + ' ' + y + ")' d='" + shapes[name] + "'/>").join('') +
    "</g><g fill='#cfe0ff' opacity='.08'>" +
    [[32, 36], [68, 30], [102, 22], [120, 74], [30, 70], [78, 82], [34, 116], [94, 122], [56, 4]]
      .map(([x, y]) => "<circle cx='" + x + "' cy='" + y + "' r='.9'/>").join('') +
    "</g></svg>");
  const red = bauble('#ff6b78', '#8c0c1f'), gold = bauble('#ffe08a', '#a9741a');

  style.textContent +=
    '.xmas-garland{position:absolute;top:0;left:0;right:0;height:44px;pointer-events:none;background:' + garland + ' repeat-x}' +
    '.xmas-bauble{position:absolute;top:-56px;width:var(--size);pointer-events:none}' +
    '.xmas-bauble::before{content:"";display:block;width:1px;height:var(--string);margin:0 auto;background:rgba(255,255,255,.3)}' +
    '.xmas-bauble::after{content:"";display:block;height:calc(var(--size) * 1.15);background:var(--art) center/contain no-repeat}' +
    '.cb-steps-card{position:relative}' +
    '.cb-steps-card::before{content:"";position:absolute;left:4px;right:4px;top:-9px;height:20px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 40px,#000 calc(100% - 40px),transparent);mask-image:linear-gradient(90deg,transparent,#000 40px,#000 calc(100% - 40px),transparent);z-index:3;pointer-events:none;background:' + snowCap + ' repeat-x}' +
    '.custom-build-section,.series-section,.contact-section{background-image:' + pattern + '}' +
    '@media(max-width:900px){.xmas-bauble{scale:.65;transform-origin:top center;translate:26px -10px}}';

  const buildSection = document.querySelector('.custom-build-section');
  if (buildSection) {
    addDecoration(buildSection, 'xmas-garland');
    const inner = buildSection.querySelector('.cb-inner');
    [['22%', 26, 70, red], ['15%', 34, 112, gold], ['8%', 28, 86, red]].forEach(([right, size, string, art]) => {
      addDecoration(inner, 'xmas-bauble', 'right:' + right + ';--size:' + size + 'px;--string:' + string + 'px;--art:' + art.replace(/;/g, '%3B'));
    });
  }

  // One piece of decoration for each remaining homepage section
  const svg = (w, h, body) => svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='" + w + "' height='" + h +
    "' viewBox='0 0 " + w + ' ' + h + "'>" + body + '</svg>');
  const dot = (x, y, r, fill) => "<circle cx='" + x + "' cy='" + y + "' r='" + r + "' fill='" + fill + "'/>";
  const shape = (d, fill, extra) => "<path d='" + d + "' fill='" + fill + "' " + (extra || '') + "/>";
  const line = (d, colour, width) => shape(d, 'none', "stroke='" + colour + "' stroke-width='" + width +
    "' stroke-linecap='round' stroke-linejoin='round'");

  // Prebuilts, "Ready to Ship": Santa's sleigh in flight
  const reindeer = (x, y, nose) => "<g transform='translate(" + x + ' ' + y + ")'>" +
    line('M14 33L5 41L0 39M19 35L15 45L9 47M40 33L49 40L56 39M36 35L42 45L49 47', '#c9924a', 3) +
    shape('M10 31C11 23 24 23 33 25L42 14C43 10 49 9 52 12L60 17C61 20 57 22 53 21L49 20L44 32C38 40 16 40 10 31Z', '#c9924a') +
    line('M46 11L43 3L37 1M43 3L46 0M50 11L53 3L59 2M53 3L52 0M11 28L6 24', '#ffe0a3', 2) +
    dot(50, 15, 1.3, '#201308') + (nose ? dot(60, 18, 3.2, '#ff3c5f') : dot(59, 18, 1.8, '#4a2c12')) + '</g>';
  const sleigh = svg(300, 84,
    line('M96 56Q130 62 150 44M150 44Q190 56 222 34', '#ffd27a', 1.2) +
    // sack and Santa
    shape('M22 45C10 42 12 24 26 24C24 18 36 17 35 24C48 24 50 40 44 47Z', '#2f8a4c') +
    shape('M52 48C50 34 56 28 64 29C72 30 76 38 76 48Z', '#d81f34') +
    dot(65, 24, 7, '#f2c29b') + shape('M59 27C59 37 72 38 72 27C68 30 63 30 59 27Z', '#fff') +
    shape('M57 20C60 9 70 9 73 19L52 13Z', '#d81f34') + line('M58 20H73', '#fff', 3.5) + dot(52, 13, 3, '#fff') +
    line('M70 36L94 44', '#d81f34', 5) + dot(96, 45, 3, '#2f8a4c') +
    // sleigh body and runner
    shape('M8 40C14 46 24 47 34 45H74C84 45 92 40 94 33C104 40 100 62 82 64H30C16 62 9 52 8 40Z', '#c4182d',
      "stroke='#ffd27a' stroke-width='2'") +
    line('M34 64L31 72M74 64L77 72M12 70Q16 76 26 74H92Q106 73 104 62', '#ffd27a', 3) +
    reindeer(146, 26) + reindeer(218, 12, true) +
    [[4, 66, 1.8], [2, 52, 1.2], [14, 79, 1.2], [118, 72, 1.6], [134, 60, 1], [126, 30, 1.4], [206, 66, 1.2], [288, 52, 1.5]]
      .map(([x, y, r]) => dot(x, y, r, '#ffe9b0')).join(''));

  // Series: a decorated tree, with a second layer of lights that twinkle
  const treeLights = [[50, 34], [40, 52], [63, 56], [30, 72], [53, 76], [73, 80], [22, 96], [44, 100], [66, 102], [82, 96]];
  const tree = svg(104, 130,
    shape('M45 108H59V122H45Z', '#6b4226') +
    ["M52 56L92 108Q72 118 52 108Q32 118 12 108Z", "M52 34L84 82Q68 91 52 82Q36 91 20 82Z", "M52 14L75 56Q64 63 52 56Q40 63 29 56Z"]
      .map((d, i) => shape(d, ['#14532d', '#1b6b39', '#238048'][i])).join('') +
    line('M36 48Q55 56 68 44M27 76Q56 90 76 68M20 101Q54 112 81 86', '#ffd27a', 2) +
    shape('M52 1L55.5 10L65 10.5L57.5 16.5L60 26L52 20.5L44 26L46.5 16.5L39 10.5L48.5 10Z', '#ffd45e') +
    shape('M20 116H38V130H20Z', '#c4182d') + line('M29 116V130M29 116C22 108 20 117 29 116C38 117 36 108 29 116', '#ffd27a', 2) +
    shape('M66 112H86V130H66Z', '#e9eef8') + line('M76 112V130M76 112C69 104 67 113 76 112C85 113 83 104 76 112', '#d81f34', 2) +
    shape('M6 130Q52 121 100 130Z', '#e9eef8'));
  const treeGlow = svg(104, 130, treeLights.map(([x, y], i) =>
    dot(x, y, 6, ['#ff3c5f', '#ffd27a', '#5ec8ff'][i % 3] + "' opacity='.3") +
    dot(x, y, 3, ['#ff3c5f', '#ffd27a', '#5ec8ff'][i % 3])).join(''));

  // Home service: a snowman technician
  const snowman = svg(96, 118,
    "<defs><radialGradient id='s' cx='.35' cy='.3' r='.8'><stop offset='.4' stop-color='#fff'/>" +
    "<stop offset='1' stop-color='#a9b8d4'/></radialGradient></defs>" +
    line('M30 66L10 52M14 55L13 46M66 66L82 58', '#8a5a33', 3) +
    // wrench
    line('M82 70V42', '#b8c2d4', 5) + line('M76 31Q73 42 82 43Q91 42 88 31', '#b8c2d4', 5) +
    dot(48, 90, 26, 'url(#s)') + dot(48, 56, 19, 'url(#s)') + dot(48, 30, 15, 'url(#s)') +
    dot(43, 27, 2, '#1b2233') + dot(54, 27, 2, '#1b2233') + shape('M48 31L64 34L48 37Z', '#ff8a2a') +
    dot(48, 55, 2.4, '#1b2233') + dot(48, 65, 2.4, '#1b2233') +
    shape('M32 41Q48 50 64 41L65 48Q48 57 31 48Z', '#d81f34') + shape('M56 49L66 70L57 72L50 52Z', '#b3132a') +
    shape('M33 20C36 2 58 0 70 18L62 20Z', '#d81f34') + line('M34 19Q48 13 63 19', '#fff', 6) + dot(71, 19, 5, '#fff') +
    shape('M8 118Q48 104 90 118Z', '#e9eef8'));

  // Contact: a wreath with a red bow
  let leaves = '';
  [['#14532d', 33], ['#1f7a3f', 29], ['#4f9a5c', 36]].forEach(([colour, radius], layer) => {
    for (let i = 0; i < 26; i++) {
      const a = (i * 360 / 26) + layer * 5;
      leaves += "<ellipse cx='60' cy='" + (60 - radius) + "' rx='5' ry='11' fill='" + colour +
        "' transform='rotate(" + a + " 60 60) rotate(55 60 " + (60 - radius) + ")'/>";
    }
  });
  const wreath = svg(120, 124, leaves +
    [[30, 40], [88, 35], [96, 70], [24, 76], [58, 25], [78, 91], [40, 90]]
      .map(([x, y]) => dot(x, y, 4.5, '#e0243a') + dot(x + 6, y + 3, 3.5, '#e0243a') + dot(x - 1, y - 1, 1.3, '#ffb3bb')).join('') +
    shape('M57 98L40 122L49 119L52 124L63 101ZM63 98L80 122L71 119L68 124L57 101Z', '#b3132a') +
    shape('M60 96C46 80 30 86 36 98C42 108 54 102 60 96ZM60 96C74 80 90 86 84 98C78 108 66 102 60 96Z', '#d81f34',
      "stroke='#ffd27a' stroke-width='1.5'") + dot(60, 96, 6, '#ffd27a'));

  // Footer: a snowy village, repeated across the page
  const pine = (x, y, h) => shape('M' + x + ' ' + (y - h) + 'l' + h * 0.22 + ' ' + h * 0.35 + 'h' + -h * 0.1 + 'l' + h * 0.24 +
    ' ' + h * 0.35 + 'h' + -h * 0.12 + 'l' + h * 0.22 + ' ' + h * 0.3 + 'h' + -h * 0.92 + 'l' + h * 0.22 + ' ' + -h * 0.3 +
    'h' + -h * 0.12 + 'l' + h * 0.24 + ' ' + -h * 0.35 + 'h' + -h * 0.1 + 'z', '#1d5c38') + dot(x, y - h, 1.6, '#eef3ff');
  const house = (x, w, h, wall) => shape('M' + x + ' 84V' + (84 - h) + 'h' + w + 'V84Z', wall) +
    shape('M' + (x - 5) + ' ' + (85 - h) + 'L' + (x + w / 2) + ' ' + (68 - h) + 'L' + (x + w + 5) + ' ' + (85 - h) + 'Z', '#eef3ff') +
    shape('M' + (x + 6) + ' ' + (90 - h) + 'h8v8h-8zM' + (x + w - 14) + ' ' + (90 - h) + 'h8v8h-8z', '#ffd27a');
  const village = svg(360, 96,
    dot(30, 18, 1, '#fff') + dot(96, 30, 1.4, '#fff') + dot(176, 12, 1, '#fff') + dot(250, 24, 1.3, '#fff') + dot(330, 14, 1, '#fff') +
    pine(22, 84, 46) + pine(44, 84, 30) + house(62, 40, 30, '#8c2a35') + pine(122, 84, 56) +
    // church with a star
    house(150, 46, 36, '#3b4a6e') + shape('M164 48V26h18v22Z', '#3b4a6e') + shape('M160 27L173 10L186 27Z', '#eef3ff') +
    shape('M173 0l2 5 5 .3-4 3.2 1.4 5-4.400-3-4.400 3 1.4-5-4-3.200 5-.3Z', '#ffd45e') +
    shape('M168 84V72a5 5 0 0 1 10 0v12Z', '#ffd27a') +
    pine(216, 84, 34) + house(238, 44, 26, '#2f5d55') + pine(300, 84, 50) + house(318, 30, 22, '#8c2a35') +
    shape('M0 82Q45 74 90 82T180 82T270 82T360 82V96H0Z', '#dfe7f7') +
    shape('M0 90Q60 84 120 90T240 90T360 90V96H0Z', '#aebbd6'));

  style.textContent +=
    '.xmas-art{position:absolute;pointer-events:none;background:center/contain no-repeat}' +
    '.pb-header,.series-header,.contact-header,.service-inner{position:relative}' +
    '.xmas-sleigh{top:-48px;right:5vw;width:300px;height:84px;background-image:' + sleigh + ';animation:xmas-fly 3s ease-in-out infinite alternate}' +
    '.xmas-tree{right:0;bottom:-8px;width:104px;height:130px;background-image:' + tree + ';filter:drop-shadow(0 0 12px rgba(255,212,94,.35))}' +
    '.xmas-tree::after{content:"";position:absolute;inset:0;background:' + treeGlow + ' center/contain no-repeat;animation:xmas-twinkle 1.2s ease-in-out infinite alternate}' +
    '.xmas-snowman{right:1.5vw;bottom:-56px;width:96px;height:118px;z-index:2;background-image:' + snowman + '}' +
    '.xmas-wreath{right:0;bottom:-14px;width:112px;height:116px;background-image:' + wreath + ';filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}' +
    '.footer{padding-top:0}' +
    '.series-section{padding-top:2.5rem}' +
    '.xmas-village{height:96px;margin-bottom:2.5rem;background:var(--bg) ' + village + ' repeat-x center bottom}' +
    '@keyframes xmas-fly{from{transform:translateY(-3px) rotate(-1deg)}to{transform:translateY(5px) rotate(1deg)}}' +
    '@media(max-width:900px){' +
    '.xmas-sleigh{top:-40px;width:200px;height:56px}' +
    '.xmas-tree{width:80px;height:100px}' +
    '.xmas-snowman{right:2vw;bottom:-46px;width:76px;height:94px}' +
    '.xmas-wreath{width:80px;height:83px;bottom:-10px}' +
    '.xmas-village{height:72px;background-size:270px 72px}' +
    // keep clear of the WhatsApp button, the subtitle and the carousel arrow
    '.xmas-snowman{right:auto;left:2vw}' +
    '.series-subtitle{padding-right:88px}' +
    '.xmas-star{translate:-52px 0}}' +
    '@media(prefers-reduced-motion:reduce){.xmas-sleigh,.xmas-tree::after{animation:none}}';

  if (buildSection) {
    [['.pb-header', 'xmas-sleigh'], ['.series-header', 'xmas-tree'], ['.service-inner', 'xmas-snowman'],
      ['.contact-header', 'xmas-wreath']].forEach(([selector, name]) => {
      const parent = document.querySelector(selector);
      if (parent) addDecoration(parent, 'xmas-art ' + name);
    });
    const footer = document.querySelector('.footer');
    if (footer) {
      addDecoration(footer, 'xmas-village');
      footer.prepend(footer.lastElementChild);
    }
  }

  // Snowfall on the hero, skipped for visitors who prefer reduced motion
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.querySelectorAll('.carousel-section, .nv-hero').forEach((hero) => {
    const canvas = document.createElement('canvas');
    canvas.className = 'snow-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    hero.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let flakes = [], width = 0, height = 0, frame = null, last = 0;

    const newFlake = () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1 + Math.random() * 2.2,
      speed: 20 + Math.random() * 35, // px per second
      phase: Math.random() * Math.PI * 2
    });

    new ResizeObserver(() => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      flakes = Array.from({ length: Math.min(110, Math.round(width / 12)) }, newFlake);
    }).observe(canvas);

    const draw = (now) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      flakes.forEach((f) => {
        f.y += f.speed * dt;
        f.x += Math.sin(now / 1000 + f.phase) * 12 * dt;
        if (f.y > height + f.r) { f.y = -f.r; f.x = Math.random() * width; }
        ctx.moveTo(f.x + f.r, f.y);
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      });
      ctx.fill();
      frame = requestAnimationFrame(draw);
    };

    // Only animate while the hero is on screen
    new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(draw); }
    }).observe(hero);
  });
})();
