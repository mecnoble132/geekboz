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
    "<circle cx='20' cy='1.5' r='2.5' fill='none' stroke='#c9a24b'/>" +
    "<path d='M13 1v7M17 1v7M23 1v7M27 1v7' stroke='#8a6a24' stroke-width='.6'/>" +
    "<path d='M2 25q4.5-5 9 0t9 0t9 0t9 0M3 31q17 8 34 0' fill='none' stroke='#ffe9b0' stroke-width='1.3'/>" +
    "<path d='M8 37h.1M14 40h.1M20 41h.1M26 40h.1M32 37h.1M11 20h.1M29 20h.1' stroke='#fff3c4' stroke-width='2' stroke-linecap='round'/>" +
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
    shape('M11 27L4 23L10 31Z', '#f3e2c4') + shape('M44 11L38 8L43 15Z', '#a8763a') +
    line('M0 39l-1 2M9 47l-2 1M56 39l2 2M49 47l2 1', '#3a2410', 3.5) + line('M36 24Q42 30 47 22', '#d81f34', 3) +
    dot(38, 27, 2, '#ffd45e') + dot(43, 28, 2, '#ffd45e') + line('M20 25Q22 34 24 39', '#d81f34', 2.5) +
    dot(18, 29, 1, '#f3e2c4') + dot(28, 31, 1, '#f3e2c4') +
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
    shape('M27 17h11v10h-11z', '#3b7dd8') + line('M32.500 17v10M32.500 17q-6-7 0 0q6-7 0 0', '#ffd27a', 1.5) +
    shape('M39 22h9v9h-9z', '#d81f34') + line('M43.500 22v9M39 26h9', '#fff', 1.2) +
    line('M28 34q-3 6 1 9M40 36q3 4 1 8', '#1f6b3a', 1.5) +
    dot(62, 23, 1, '#201308') + dot(68, 23, 1, '#201308') + dot(65, 26, 1.8, '#e8957a') +
    line('M52 40H76', '#201308', 3) + shape('M61 38h6v5h-6z', '#ffd27a') +
    line('M16 50Q30 60 50 55T86 48M24 52q-6-1-4-5t5-1M82 50q7 1 5-5t-6-2', '#ffd27a', 1.4) +
    dot(40, 53, 2, '#ffe9b0') + dot(52, 52, 2, '#ffe9b0') + dot(64, 51, 2, '#ffe9b0') +
    line('M130 70l8 0M134 66v8M276 68h6M279 65v6', '#ffe9b0', 1) +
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
    line('M40 40l-6 8M52 36v9M64 40l6 8M34 66l-7 8M46 66l-3 9M60 66l4 9M72 66l6 8M26 92l-8 9M40 94l-3 9M54 92l1 10M68 94l4 9M80 92l7 8',
      '#4fae6e', 1.5) +
    line('M29 56q5 3 9 0M66 56q5 2 9 0M20 82q6 3 11-1M73 82q6 3 11 0M12 108q7 3 13-1M79 108q7 3 13 0', '#eef3ff', 3) +
    [[42, 50], [51, 51], [61, 48], [34, 78], [44, 82], [56, 83], [66, 78], [28, 104], [40, 108], [54, 109], [68, 105], [78, 98]]
      .map(([x, y]) => dot(x, y, 1.1, '#fff3c4')).join('') +
    [[54, 40, '#d81f34'], [42, 68, '#ffd45e'], [66, 66, '#d81f34'], [32, 94, '#3b7dd8'], [56, 96, '#ffd45e'], [74, 98, '#d81f34']]
      .map(([x, y, c]) => line('M' + x + ' ' + (y - 6) + 'v3', '#c9a24b', 1) + dot(x, y, 4, c) +
        dot(x - 1.3, y - 1.3, 1.1, '#fff')).join('') +
    line('M49 118v-9M56 120v-11', '#8a5a33', 1) +
    shape('M52 1L55.5 10L65 10.5L57.5 16.5L60 26L52 20.5L44 26L46.5 16.5L39 10.5L48.5 10Z', '#ffd45e') +
    shape('M20 116H38V130H20Z', '#c4182d') + line('M29 116V130M29 116C22 108 20 117 29 116C38 117 36 108 29 116', '#ffd27a', 2) +
    shape('M66 112H86V130H66Z', '#e9eef8') + line('M76 112V130M76 112C69 104 67 113 76 112C85 113 83 104 76 112', '#d81f34', 2) +
    shape('M6 130Q52 121 100 130Z', '#e9eef8') +
    shape('M52 6l2 6 6 .5-5 3.500 1.500 6-4.5-3.500-4.5 3.500 1.500-6-5-3.500 6-.5Z', '#fff3c4'));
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
    [[41, 35], [44, 37.500], [48, 38.500], [52, 37.500], [55, 35]].map(([x, y]) => dot(x, y, 1.1, '#1b2233')).join('') +
    dot(39, 32, 2.5, '#ffb3bb') + dot(58, 32, 2.5, '#ffb3bb') +
    line('M38 45l-2 7M48 48v7M58 45l2 7M54 59l9-3M57 65l8-2', '#ffd27a', 2) + line('M58 72l-1 5M62 71l1 5M66 70l1 4', '#b3132a', 1.5) +
    dot(10, 52, 5, '#2f8a4c') + dot(82, 58, 5.5, '#2f8a4c') +
    line('M24 82Q48 92 72 82', '#6b4226', 5) + shape('M43 83h10v9h-10z', '#ffd27a') +
    line('M32 85v11', '#d81f34', 4) + line('M32 96v6', '#b8c2d4', 2) + line('M63 86v12M59 86h8', '#b8c2d4', 3) +
    line('M40 14Q52 6 62 14', '#8c0c1f', 2) +
    line('M8 22v10M3 27h10M84 8v8M80 12h8M88 100v8M84 104h8', '#cfe0ff', 1.2) +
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
  for (let i = 0; i < 72; i++) {
    const a = i * Math.PI / 36, r = 28 + (i % 3) * 6;
    const x = 60 + r * Math.cos(a), y = 60 + r * Math.sin(a);
    leaves += line('M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'l' + (7 * Math.cos(a + 1.1)).toFixed(1) + ' ' +
      (7 * Math.sin(a + 1.1)).toFixed(1), i % 2 ? '#8fd19a' : '#0f3d24', 1.2);
  }
  leaves += line('M26 62C30 40 50 28 66 30S96 48 94 66', '#ffd27a', 1.6) +
    [[42, 30], [94, 54], [30, 90], [80, 26]].map(([x, y]) => dot(x, y, 5.5, '#f2bd45') + dot(x - 1.8, y - 1.8, 1.6, '#fff3c4')).join('') +
    [[22, 56], [72, 96], [96, 82]].map(([x, y]) => shape('M' + x + ' ' + (y - 6) + 'l1.800 4 4.200.500-3 3 .8 4.5-3.800-2.200-3.800 2.200.8-4.5-3-3 4.200-.5Z', '#ffe08a')).join('');
  const wreath = svg(120, 124, leaves +
    [[30, 40], [88, 35], [96, 70], [24, 76], [58, 25], [78, 91], [40, 90]]
      .map(([x, y]) => dot(x, y, 4.5, '#e0243a') + dot(x + 6, y + 3, 3.5, '#e0243a') + dot(x - 1, y - 1, 1.3, '#ffb3bb')).join('') +
    shape('M57 98L40 122L49 119L52 124L63 101ZM63 98L80 122L71 119L68 124L57 101Z', '#b3132a') +
    shape('M60 96C46 80 30 86 36 98C42 108 54 102 60 96ZM60 96C74 80 90 86 84 98C78 108 66 102 60 96Z', '#d81f34',
      "stroke='#ffd27a' stroke-width='1.5'") +
    line('M54 95Q46 90 38 93M66 95Q74 90 82 93M54 99Q47 104 42 101M66 99Q73 104 78 101', '#8c0c1f', 1.5) +
    line('M50 108L45 117M70 108L75 117', '#ffd27a', 1) + dot(60, 96, 6, '#ffd27a') + dot(58, 94, 2, '#fff3c4'));

  // Footer: a snowy village, repeated across the page
  const pine = (x, y, h) => shape('M' + x + ' ' + (y - h) + 'l' + h * 0.22 + ' ' + h * 0.35 + 'h' + -h * 0.1 + 'l' + h * 0.24 +
    ' ' + h * 0.35 + 'h' + -h * 0.12 + 'l' + h * 0.22 + ' ' + h * 0.3 + 'h' + -h * 0.92 + 'l' + h * 0.22 + ' ' + -h * 0.3 +
    'h' + -h * 0.12 + 'l' + h * 0.24 + ' ' + -h * 0.35 + 'h' + -h * 0.1 + 'z', '#1d5c38') + dot(x, y - h, 1.6, '#eef3ff');
  const house = (x, w, h, wall) => shape('M' + (x + w - 10) + ' ' + (68 - h) + 'h6v12h-6z', '#7a4a3a') +
    line('M' + (x + w - 7) + ' ' + (64 - h) + 'q-5-4 0-8t0-8', 'rgba(220,230,250,.45)', 2.5) + shape('M' + x + ' 84V' + (84 - h) + 'h' + w + 'V84Z', wall) +
    shape('M' + (x - 5) + ' ' + (85 - h) + 'L' + (x + w / 2) + ' ' + (68 - h) + 'L' + (x + w + 5) + ' ' + (85 - h) + 'Z', '#eef3ff') +
    shape('M' + (x + 6) + ' ' + (90 - h) + 'h8v8h-8zM' + (x + w - 14) + ' ' + (90 - h) + 'h8v8h-8z', '#ffd27a') +
    line('M' + (x + 10) + ' ' + (90 - h) + 'v8M' + (x + 6) + ' ' + (94 - h) + 'h8M' + (x + w - 10) + ' ' + (90 - h) + 'v8M' +
      (x + w - 14) + ' ' + (94 - h) + 'h8', '#7a4a10', 1) +
    shape('M' + (x + w / 2 - 4) + ' 84v-12h8v12z', '#4a2c1c') + dot(x + w / 2 + 2, 78, .9, '#ffd27a') +
    shape('M' + (x + w / 2) + ' ' + (74 - h) + 'l1.500 3.500 4 .5-3 2.500 1 4-3.500-2-3.500 2 1-4-3-2.500 4-.5z', '#ffd45e');
  const village = svg(360, 96,
    dot(30, 18, 1, '#fff') + dot(96, 30, 1.4, '#fff') + dot(176, 12, 1, '#fff') + dot(250, 24, 1.3, '#fff') + dot(330, 14, 1, '#fff') +
    pine(22, 84, 46) + pine(44, 84, 30) + house(62, 40, 30, '#8c2a35') + pine(122, 84, 56) +
    // church with a star
    house(150, 46, 36, '#3b4a6e') + shape('M164 48V26h18v22Z', '#3b4a6e') + shape('M160 27L173 10L186 27Z', '#eef3ff') +
    shape('M173 0l2 5 5 .3-4 3.2 1.4 5-4.4-3-4.4 3 1.4-5-4-3.200 5-.3Z', '#ffd45e') +
    shape('M168 84V72a5 5 0 0 1 10 0v12Z', '#ffd27a') +
    pine(216, 84, 34) + house(238, 44, 26, '#2f5d55') + pine(300, 84, 50) + house(318, 30, 22, '#8c2a35') +
    "<path d='M286 8a11 11 0 1 0 12 17a9 9 0 0 1-12-17Z' fill='#fff3c4'/>" +
    line('M14 62h16M36 72h16M114 56h16M208 70h16M292 62h16', '#eef3ff', 1.5) +
    line('M168 36h10M173 31v12', '#ffd27a', 1.5) +
    shape('M0 82Q45 74 90 82T180 82T270 82T360 82V96H0Z', '#dfe7f7') +
    shape('M0 90Q60 84 120 90T240 90T360 90V96H0Z', '#aebbd6') +
    dot(106, 79, 6, '#fff') + dot(106, 70, 4.5, '#fff') + line('M102 73h8', '#d81f34', 2) + dot(105, 69, .8, '#1b2233') +
    dot(108, 69, .8, '#1b2233') + shape('M102 66h8l-4-7z', '#d81f34'));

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

  // Section dividers, a different one on each join (the hero and footer have their own)
  const stripes = svg(24, 8, shape('M0 0H24V8H0Z', '#f4f6fb') + shape('M0 8L8 0H18L10 8Z', '#d81f34') +
    shape('M0 0H24V1.800H0Z', '#fff', "opacity='.5'") + shape('M0 5.500H24V8H0Z', '#000', "opacity='.25'"));
  const bow = svg(64, 44, shape('M29 22L18 42L25 39L28 43L35 24ZM35 22L46 42L39 39L36 43L29 24Z', '#a50f26') +
    shape('M32 18C20 2 2 6 7 19C11 30 25 25 32 18ZM32 18C44 2 62 6 57 19C53 30 39 25 32 18Z', '#d81f34',
      "stroke='#ffd27a' stroke-width='1.5'") +
    line('M27 17Q18 10 11 13M37 17Q46 10 53 13M27 21Q19 26 13 23M37 21Q45 26 51 23', '#8c0c1f', 1.5) +
    line('M24 40L29 27M40 40L35 27', '#ffd27a', 1) + dot(32, 19, 6, '#ffd27a') + dot(30, 17, 2, '#fff3c4'));
  const leaf = 'M0 0C6-3 8-11 15-9C17-14 25-14 28-9C33-13 40-8 46 0C40 8 33 13 28 9C25 14 17 14 15 9C8 11 6 3 0 0Z';
  const hollyLeaf = (turn) => "<g transform='translate(60 20) rotate(" + turn + ")'>" + shape(leaf, '#1f7a3f') +
    line('M3 0H40M12 0l6-7M22 0l6-7M32 0l5-5M12 0l6 7M22 0l6 7M32 0l5 5', '#6fbf7f', 1) + '</g>';
  const sprig = (flip) => "<g transform='translate(60 20) scale(" + flip + " 1)'>" +
    line('M6 0Q34 -4 58 -10M20 -2l8-10M20 -2l10 8M34 -4l8-9M34 -4l10 7M46 -7l7-7M46 -7l9 4', '#2f8a4c', 1.6) +
    "<ellipse cx='20' cy='11' rx='6' ry='8' fill='#8a5a33' transform='rotate(-55 20 11)'/>" +
    line('M16 9l5-4M17 13l8-6M21 15l5-4', '#c9924a', 1.2) + dot(52, 6, 2.2, '#ffd45e') + dot(42, -15, 1.8, '#ffd45e') + '</g>';
  const holly = svg(120, 40, sprig(1) + sprig(-1) + hollyLeaf(-4) + hollyLeaf(184) +
    dot(55, 18, 5.5, '#e0243a') + dot(65, 17, 5.5, '#c4182d') + dot(60, 26, 5.5, '#e0243a') +
    dot(53.5, 16.5, 1.5, '#ffb3bb') + dot(63.5, 15.5, 1.5, '#ffb3bb') + dot(58.5, 24.5, 1.5, '#ffb3bb'));
  const icicles = svg(160, 30, "<defs><linearGradient id='i' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#fff'/>" +
    "<stop offset='1' stop-color='#8fc4ff'/></linearGradient></defs>" +
    shape('M0 0H160V5Q156 6 154 16Q152 6 146 6Q141 7 138 28Q135 7 128 6Q122 5 119 13Q116 5 108 6Q103 7 100 22' +
      'Q97 7 90 6Q84 5 81 11Q78 5 70 6Q64 7 61 30Q58 7 50 6Q45 5 42 17Q39 5 32 6Q26 7 23 23Q20 7 14 6Q9 5 7 12Q5 5 0 5Z',
    'url(#i)') + shape('M0 0H160V4Q150 9 140 4Q128 10 116 4Q104 8 92 4Q80 10 66 4Q52 8 40 4Q26 10 14 4Q6 8 0 4Z', '#fff') +
    line('M20 8v9M58 8v15M98 8v10M135 8v12', '#fff', 1.2) +
    line('M48 20h6M51 17v6M126 22h6M129 19v6M80 17h4M82 15v4', '#eaf5ff', .8));
  const bell = (x, y, turn) => "<g transform='translate(" + x + ' ' + y + ') rotate(' + turn + ")'>" +
    dot(0, 27, 4, '#a9741a') + shape('M-15 25C-8 20-11 2 0 2S8 20 15 25Z', '#f2bd45') +
    line('M-6 19C-6 10-4 6-1 5', '#ffe9b0', 2.5) + line('M-15 25H15', '#ffe08a', 3) +
    line('M-10 18q5 3 10 0t10 0', '#a9741a', 1.4) + line('M-8.500 13H8.500', '#d81f34', 2) + dot(0, 1.5, 2.5, '#a9741a') + '</g>';
  const bells = svg(90, 50, bell(30, 8, 20) + bell(60, 8, -20) +
    shape('M45 8C36-3 24 2 28 9C32 15 41 12 45 8ZM45 8C54-3 66 2 62 9C58 15 49 12 45 8Z', '#d81f34') + dot(45, 8, 4.5, '#ff5565') +
    shape('M42 9Q30 18 20 9Q30 6 42 9ZM48 9Q60 18 70 9Q60 6 48 9Z', '#1f7a3f') + line('M40 10L24 10M50 10L66 10', '#6fbf7f', .8) +
    line('M41 6Q36 1 30 5M49 6Q54 1 60 5', '#8c0c1f', 1.2) + dot(42, 13, 2.8, '#e0243a') + dot(48, 13, 2.8, '#c4182d'));
  const rule = 'linear-gradient(90deg,transparent,rgba(255,210,122,.7) 25%,rgba(255,210,122,.7) 75%,transparent)';

  style.textContent +=
    '.xmas-divider{position:relative;height:0;z-index:5;pointer-events:none}' +
    '.xmas-divider::before,.xmas-divider::after{content:"";position:absolute;left:0;right:0}' +
    '.xmas-ribbon::before{top:-4px;height:8px;background:' + stripes + ' repeat-x}' +
    '.xmas-ribbon::after{top:-19px;height:44px;background:' + bow + ' center/contain no-repeat}' +
    '.xmas-holly::before,.xmas-bells::before{top:0;height:1px;background:' + rule + '}' +
    '.xmas-holly::after{top:-20px;height:40px;background:' + holly + ' center/contain no-repeat}' +
    '.xmas-icicles::before{top:0;height:30px;background:' + icicles + ' repeat-x}' +
    '.xmas-bells::after{top:-10px;left:calc(50% - 45px);width:90px;height:50px;background:' + bells + ' center/contain no-repeat;transform-origin:50% 10px;' +
    'animation:xmas-sway 2s ease-in-out infinite alternate}' +
    // the bow moves left on phones, clear of the sleigh
    '@media(max-width:900px){.xmas-ribbon::after{background-position:14% center}}' +
    '@media(prefers-reduced-motion:reduce){.xmas-bells::after{animation:none}}';

  if (buildSection) {
    [['.pb-header', 'xmas-sleigh'], ['.series-header', 'xmas-tree'], ['.service-inner', 'xmas-snowman'],
      ['.contact-header', 'xmas-wreath']].forEach(([selector, name]) => {
      const parent = document.querySelector(selector);
      if (parent) addDecoration(parent, 'xmas-art ' + name);
    });
    [['.custom-build-section', 'xmas-ribbon'], ['.prebuilts-section', 'xmas-holly'], ['.series-section', 'xmas-icicles'],
      ['.service-section', 'xmas-bells']].forEach(([selector, name]) => {
      const section = document.querySelector(selector);
      if (!section) return;
      addDecoration(section.parentElement, 'xmas-divider ' + name);
      section.after(section.parentElement.lastElementChild);
    });
  }

  // Prebuilts page: garland and baubles on the header, holly below it
  const shop = document.querySelector('.pb-layout');
  const shopHeader = shop && document.querySelector('.page-header');
  if (shopHeader) {
    style.textContent +=
      '.xmas-shop{position:relative;padding-top:calc(var(--nav-h) + 92px)}' +
      '.xmas-shop .xmas-garland{top:calc(var(--nav-h) + 18px)}' +
      '.xmas-shop .xmas-bauble{top:calc(var(--nav-h) + 40px);translate:none;scale:1}' +
      '@media(max-width:768px){.xmas-shop .xmas-bauble{scale:.65;transform-origin:top center}' +
      '}';
    shopHeader.classList.add('xmas-shop');
    addDecoration(shopHeader, 'xmas-garland');
    [['left:4%', 26, 50, red], ['left:12%', 34, 96, gold], ['right:12%', 30, 84, gold], ['right:4%', 34, 54, red]]
      .forEach(([side, size, string, art], i) => {
        // the longer strings are left off narrow screens, where they would cross the text
        addDecoration(shopHeader, 'xmas-bauble' + (i === 1 || i === 2 ? ' xmas-wide' : ''),
          side + ';--size:' + size + 'px;--string:' + string + 'px;--art:' + art.replace(/;/g, '%3B'));
      });
    style.textContent += '@media(max-width:768px){.xmas-wide{display:none}}';
    addDecoration(shopHeader.parentElement, 'xmas-divider xmas-holly');
    shopHeader.after(shopHeader.parentElement.lastElementChild);
  }

  const footer = document.querySelector('.footer');
  if (footer && (buildSection || shop)) {
    addDecoration(footer, 'xmas-village');
    footer.prepend(footer.lastElementChild);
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
