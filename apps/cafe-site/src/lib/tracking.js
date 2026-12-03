const UTM_KEY = 'gv_utm_params';

export function captureUtmParams() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const incoming = {
    utmSource: params.get('utm_source'),
    utmCampaign: params.get('utm_campaign'),
    utmContent: params.get('utm_content'),
  };
  if (incoming.utmSource || incoming.utmCampaign || incoming.utmContent) {
    try {
      sessionStorage.setItem(UTM_KEY, JSON.stringify(incoming));
    } catch {
      // ignore storage quota errors
    }
    return incoming;
  }
  try {
    const saved = sessionStorage.getItem(UTM_KEY);
    return saved ? JSON.parse(saved) : {};
  } catch {
    return {};
  }
}

export function initAdTracking() {
  if (typeof window === 'undefined') return;

  const pixelId = import.meta.env.VITE_META_PIXEL_ID;
  if (pixelId && !window.fbq) {
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', pixelId);
    window.fbq('track', 'PageView');
  }

  const gaId = import.meta.env.VITE_GA_MEASUREMENT_ID;
  if (gaId && !window.gtag) {
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', gaId);
  }
}

export function trackEvent(name, params = {}) {
  if (typeof window === 'undefined') return;
  if (typeof window.gtag === 'function') {
    window.gtag('event', name, params);
  }
  if (typeof window.fbq === 'function') {
    const metaMap = {
      BookingConfirmed: 'Schedule',
      DirectionsClick: 'FindLocation',
      CallClick: 'Contact',
      OfferCopied: 'Lead',
    };
    const std = metaMap[name];
    if (std) {
      window.fbq('track', std, params);
    } else {
      window.fbq('trackCustom', name, params);
    }
  }
}
