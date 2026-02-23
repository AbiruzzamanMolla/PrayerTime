// Standalone vanilla JS content script for PrayerTime floating overlay
(function() {
  let appSettings = {};
  let prayerData = null; // { timings, hijriDate, timezone }
  let overlayContainer = null;
  let shadowRoot = null;
  let timerInterval = null;

  const DEFAULT_SETTINGS = {
    overlayEnabled: false,
    overlayPosition: 'top-right',
    overlayOpacity: 100,
    overlaySize: 'medium',
    overlayClickThrough: false,
    primaryColor: '#170939',
    bgColor: '#ffffff',
    bgType: 'gradient',
    gradientStart: '#d7bedc',
    gradientEnd: '#ecdfee',
    gradientAngle: 100,
  };

  function init() {
    chrome.storage.local.get(['appSettings', 'prayerTimesCache'], (result) => {
      if (result.appSettings) {
        appSettings = { ...DEFAULT_SETTINGS, ...result.appSettings };
      }
      if (result.prayerTimesCache && result.prayerTimesCache.data) {
        prayerData = result.prayerTimesCache.data;
      }

      createOverlay();
      updateOverlayUI();
      startTimer();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') {
        if (changes.appSettings) {
          appSettings = { ...DEFAULT_SETTINGS, ...changes.appSettings.newValue };
          updateOverlayUI();
        }
        if (changes.prayerTimesCache) {
          prayerData = changes.prayerTimesCache.newValue ? changes.prayerTimesCache.newValue.data : null;
          updateTimerDisplay(); // immediate update
        }
      }
    });
  }

  function createOverlay() {
    if (document.getElementById('prayertime-extension-overlay')) return;

    overlayContainer = document.createElement('div');
    overlayContainer.id = 'prayertime-extension-overlay';
    // Use fixed positioning so it overlays everything
    overlayContainer.style.position = 'fixed';
    overlayContainer.style.zIndex = '2147483647'; // Max z-index
    
    // Create shadow DOM to prevent host page CSS from affecting the overlay
    shadowRoot = overlayContainer.attachShadow({ mode: 'closed' });

    const wrapper = document.createElement('div');
    wrapper.id = 'pt-wrapper';
    
    // Add inside shadow root
    shadowRoot.innerHTML = `
      <style>
        #pt-wrapper {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          font-family: system-ui, -apple-system, sans-serif;
          border-radius: 12px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
          transition: all 0.3s ease;
          box-sizing: border-box;
          overflow: hidden;
          color: var(--primary-color, #170939);
        }
        .pt-header {
          font-weight: 600;
          margin-bottom: 4px;
        }
        .pt-time {
          font-variant-numeric: tabular-nums;
        }
        
        /* Sizes */
        .size-small { padding: 8px 12px; font-size: 12px; }
        .size-medium { padding: 12px 16px; font-size: 14px; }
        .size-large { padding: 16px 24px; font-size: 18px; }
      </style>
      <div id="pt-wrapper" class="size-medium">
        <div class="pt-header" id="pt-prayer-name">PrayerTime</div>
        <div class="pt-time" id="pt-remaining-time">Loading...</div>
      </div>
    `;

    document.body.appendChild(overlayContainer);
  }

  function updateOverlayUI() {
    if (!overlayContainer || !shadowRoot) return;

    if (!appSettings.overlayEnabled) {
      overlayContainer.style.display = 'none';
      return;
    }
    overlayContainer.style.display = 'block';

    // Position
    overlayContainer.style.top = 'auto';
    overlayContainer.style.bottom = 'auto';
    overlayContainer.style.left = 'auto';
    overlayContainer.style.right = 'auto';
    overlayContainer.style.transform = 'none';

    const margin = '20px';
    switch (appSettings.overlayPosition) {
      case 'top-left':
        overlayContainer.style.top = margin;
        overlayContainer.style.left = margin;
        break;
      case 'bottom-left':
        overlayContainer.style.bottom = margin;
        overlayContainer.style.left = margin;
        break;
      case 'bottom-right':
        overlayContainer.style.bottom = margin;
        overlayContainer.style.right = margin;
        break;
      case 'center':
        overlayContainer.style.top = '50%';
        overlayContainer.style.left = '50%';
        overlayContainer.style.transform = 'translate(-50%, -50%)';
        break;
      case 'top-right':
      default:
        overlayContainer.style.top = margin;
        overlayContainer.style.right = margin;
        break;
    }

    // Opacity
    const opacity = (appSettings.overlayOpacity !== undefined ? appSettings.overlayOpacity : 100) / 100;
    overlayContainer.style.opacity = opacity.toString();

    // Click-through
    if (appSettings.overlayClickThrough) {
      overlayContainer.style.pointerEvents = 'none';
    } else {
      overlayContainer.style.pointerEvents = 'auto';
    }

    // Size
    const wrapper = shadowRoot.getElementById('pt-wrapper');
    if (wrapper) {
      wrapper.className = `size-${appSettings.overlaySize || 'medium'}`;
      
      // Update theming directly on the wrapper element
      wrapper.style.color = appSettings.primaryColor || '#170939';
      
      if (appSettings.bgType === 'solid') {
        wrapper.style.background = appSettings.bgColor || '#ffffff';
      } else {
        const angle = appSettings.gradientAngle || 100;
        const start = appSettings.gradientStart || '#d7bedc';
        const end = appSettings.gradientEnd || '#ecdfee';
        wrapper.style.background = `linear-gradient(${angle}deg, ${start} 0%, ${end} 100%)`;
      }
    }
  }

  function startTimer() {
    if (timerInterval) clearInterval(timerInterval);
    updateTimerDisplay(); // initial run
    timerInterval = setInterval(updateTimerDisplay, 1000);
  }

  // --- Helper parsing methods ported from the React App ---
  function getCurrentTimeInZone(timezone) {
    if (!timezone) return new Date();
    try {
      const now = new Date();
      const tzString = now.toLocaleString('en-US', { timeZone: timezone });
      return new Date(tzString);
    } catch(e) {
      return new Date();
    }
  }

  function parseTime(timeString, timezone) {
    if (!timeString) return null;
    const parts = timeString.split(":");
    if (parts.length < 2) return null;
    const hours = parseInt(parts[0], 10);
    const minutes = parseInt(parts[1], 10);
    const date = getCurrentTimeInZone(timezone);
    date.setHours(hours, minutes, 0, 0);
    return date;
  }

  function formatDuration(durationMs) {
    if (durationMs < 0) return "0s";
    const totalSeconds = Math.floor(durationMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    
    if (hours > 0) {
      return `${hours}h ${minutes}m ${seconds}s`;
    }
    return `${minutes}m ${seconds}s`;
  }

  function updateTimerDisplay() {
    if (!overlayContainer || !shadowRoot || !appSettings.overlayEnabled) return;
    
    const wrapper = shadowRoot.getElementById('pt-wrapper');
    const nameEl = shadowRoot.getElementById('pt-prayer-name');
    const timeEl = shadowRoot.getElementById('pt-remaining-time');
    
    if (!prayerData || !prayerData.timings) {
      nameEl.innerText = 'PrayerTime';
      timeEl.innerText = 'Setup app to view';
      return;
    }

    const timings = prayerData.timings;
    const timezone = prayerData.timezone;
    const now = getCurrentTimeInZone(timezone);

    if (appSettings.ramadanMode) {
      const fajr = parseTime(timings.Fajr, timezone);
      const maghrib = parseTime(timings.Maghrib, timezone);
      if (fajr && maghrib) {
        let end, targetName;
        if (now >= fajr && now < maghrib) {
          end = maghrib;
          targetName = "Iftar";
        } else {
          targetName = "Sehri";
          if (now >= maghrib) {
            const nextFajr = new Date(fajr);
            nextFajr.setDate(nextFajr.getDate() + 1);
            end = nextFajr;
          } else {
            end = fajr;
          }
        }
        const diff = end.getTime() - now.getTime();
        nameEl.innerText = `${targetName} ends in`;
        timeEl.innerText = formatDuration(diff);
        return;
      }
    }
    
    const prayerOrder = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"];
    let currentPrayer = null;
    let nextPrayerTimeDate = null;

    // Same logic as getNextPrayerTime
    for (let i = 0; i < prayerOrder.length; i++) {
        const prayer = prayerOrder[i];
        const nextPrayer = prayerOrder[i + 1] || prayerOrder[0];
        
        if (timings[prayer] && timings[nextPrayer]) {
            const pTime = parseTime(timings[prayer], timezone);
            const npTime = parseTime(timings[nextPrayer], timezone);
            
            if (prayer === "Isha") {
                const tomorrowFajr = parseTime(timings.Fajr, timezone);
                tomorrowFajr.setDate(tomorrowFajr.getDate() + 1);
                
                if (now >= pTime || now < parseTime(timings.Fajr, timezone)) {
                    currentPrayer = "Isha";
                    break;
                }
            } else {
                if (now >= pTime && now < npTime) {
                    currentPrayer = prayer;
                    break;
                }
            }
        }
    }

    let nextPrayerTarget = null;
    for (const prayer of prayerOrder) {
        if (timings[prayer]) {
            const pTime = parseTime(timings[prayer], timezone);
            if (now < pTime) {
                nextPrayerTimeDate = pTime;
                nextPrayerTarget = prayer;
                break;
            }
        }
    }

    if (!nextPrayerTimeDate) {
        // Next is tomorrow's Fajr
        nextPrayerTimeDate = parseTime(timings.Fajr, timezone);
        nextPrayerTimeDate.setDate(nextPrayerTimeDate.getDate() + 1);
        nextPrayerTarget = "Fajr";
    }

    if (currentPrayer) {
      const displayName = currentPrayer === 'Sunrise' ? 'Salatud Doha' : currentPrayer;
      nameEl.innerText = `${displayName} ends in`;
    } else {
      nameEl.innerText = 'Next Prayer in';
    }

    if (nextPrayerTimeDate) {
        const diff = nextPrayerTimeDate.getTime() - now.getTime();
        timeEl.innerText = formatDuration(diff);
    } else {
        timeEl.innerText = '--:--:--';
    }
  }

  // Only init in the top frame to avoid duplicates in iframes
  if (window === window.top) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
  // --- Add dummy listener to prevent "Unchecked runtime.lastError" ---
  // If the popup or background tries to message the tab, returning true keeps the port open briefly.
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    sendResponse({ status: 'ok' });
    return true; 
  });

  // Also catch long-lived connection attempts to prevent port closed errors
  chrome.runtime.onConnect.addListener((port) => {
    port.onMessage.addListener((msg) => {
      // Dummy listener
    });
  });

})();
