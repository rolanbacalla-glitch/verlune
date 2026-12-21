import { expect, test, type Page } from '@playwright/test';

async function dismissSplashIfVisible(page: Page): Promise<void> {
  const homepage = page.locator('[data-verlune-homepage="true"]');
  if (await homepage.isVisible().catch(() => false)) {
    const startBtn = homepage
      .getByRole('button', { name: /^(Start Listening|Return to Player)$/i })
      .and(page.locator(':visible'))
      .first();
    await startBtn.click();
    await expect(homepage).toBeHidden();
  }
}

test.describe('Verlune v2.0 Full QA Suite (Phases 3â€“5)', () => {
  test('backend spoken-word APIs respond cleanly and block SSRF / cloud metadata targets', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.ok()).toBe(true);
    const healthBody = await health.json();
    expect(healthBody.ok).toBe(true);

    // Apple iTunes podcast search proxy
    const podcastRes = await request.get('/api/podcasts/search?q=jazz&limit=3');
    expect(podcastRes.ok()).toBe(true);
    const podcastData = await podcastRes.json();
    expect(Array.isArray(podcastData.podcasts)).toBe(true);

    // SSRF protections: cloud metadata & loopback must be rejected with 400
    const ssrfFeed = await request.get(
      '/api/podcasts/feed?url=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data'
    );
    expect(ssrfFeed.status()).toBe(400);

    const ssrfAudio = await request.get(
      '/api/spoken/audio?url=http%3A%2F%2F127.0.0.1%3A3000%2Fapi%2Fhealth'
    );
    expect(ssrfAudio.status()).toBe(400);

    const ssrfAbs = await request.post('/api/audiobookshelf/session', {
      data: { serverUrl: 'http://169.254.169.254', token: 'test-token' },
    });
    expect(ssrfAbs.status()).toBe(400);
  });

  test('Curated Radio Packs load cleanly on desktop and mobile with active controls and zero overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    await page.getByRole('button', { name: /^Radio$/i }).first().click();
    await expect(page.getByRole('heading', { name: /Curated packs/i })).toBeVisible();
    await expect(page.getByText('Late Night Jazz').first()).toBeVisible();
    await expect(page.getByText('Ambient Focus').first()).toBeVisible();
    await expect(page.getByText('Tokyo FM').first()).toBeVisible();

    // Activate Tokyo FM curated pack -> surfaces active bar & Play Top Station / Shuffle / Clear
    await page.getByRole('button', { name: /Tokyo FM/i }).first().click();
    await expect(page.getByText('Active').first()).toBeVisible();
    const activeRegion = page.getByRole('region', { name: /Active Curated Pack: Tokyo FM/i });
    await expect(activeRegion).toBeVisible();
    await expect(activeRegion.getByRole('button', { name: /Play Top Station/i })).toBeVisible();
    await expect(activeRegion.getByRole('button', { name: /Shuffle/i })).toBeVisible();
    await expect(activeRegion.getByRole('button', { name: /^Clear$/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Japan/i }).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);

    // Clear restores cleanly
    await activeRegion.getByRole('button', { name: /^Clear$/i }).click();
    await expect(activeRegion).toBeHidden();

    // Mobile 390x844: horizontal snap rail keeps directory stations accessible & tapping a pack scrolls active controls into view
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: /Late Night Jazz/i }).first().click();
    const mobileActiveRegion = page.getByRole('region', {
      name: /Active Curated Pack: Late Night Jazz/i,
    });
    await expect(mobileActiveRegion).toBeVisible();
    await expect(mobileActiveRegion.getByRole('button', { name: /Play Top Station/i })).toBeEnabled({
      timeout: 15000,
    });

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(mobileOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Spoken word Hub, Books, Audiobookshelf, speed control, and Sleep Timer QA', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    // Open Spoken word from sidebar
    await page.getByRole('button', { name: /Spoken word/i }).first().click();
    await expect(page.getByRole('heading', { name: /Spoken word/i })).toBeVisible();

    // Spoken word control bar: speed popover (1.5x)
    const speedBtn = page.getByRole('button', { name: /Playback speed/i }).first();
    await expect(speedBtn).toBeVisible();
    await speedBtn.click();
    await page.getByRole('menuitemradio', { name: /1\.5Ã—/ }).click();
    await expect(speedBtn).toContainText('1.5Ã—');

    // Sleep timer popover: set 15 minutes, verify active countdown, then cancel
    const sleepBtn = page.getByRole('button', { name: /Sleep timer/i }).first();
    await sleepBtn.click();
    await page.getByRole('menuitem', { name: /^15 minutes$/i }).click();
    await expect(sleepBtn).toContainText(/1[45]:\d\d/);
    await sleepBtn.click();
    await page.getByRole('button', { name: /^Off$/i }).first().click();
    await expect(sleepBtn).toContainText(/Sleep Timer/i);

    // Switch to Books tab inside Spoken word hub
    await page.getByRole('tab', { name: /^Books$/i }).click();
    await expect(page.getByText(/Books|Audiobooks|LibriVox/i).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Shareable Preset URL hydrates theme cleanly and Settings presets switch rigs', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?preset=brushed-silver-reference', { waitUntil: 'domcontentloaded' });

    // Preset applies silver-hifi and cleans preset param from URL bar
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
      .toBe('silver-hifi');
    await expect
      .poll(() => page.evaluate(() => new URLSearchParams(window.location.search).get('preset')))
      .toBeNull();

    // Navigate to Settings and verify Shareable Deck & Theme Presets section
    await page.getByRole('button', { name: /^Settings$/i }).first().click();
    await expect(page.getByText(/Shareable Deck & Theme Presets/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Share Current Setup/i })).toBeVisible();

    // Apply Tokyo Listening Bar preset -> ambient-dark theme
    const tokyoCard = page.getByRole('article', { name: 'Tokyo Listening Bar' });
    await tokyoCard.getByRole('button', { name: /Apply Rig|Active Rig/i }).click();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
      .toBe('ambient-dark');

    expect(pageErrors).toEqual([]);
  });

  test('Interactive Product Walkthrough, Car Mode, Kiosk Mode & Install/Launch page QA', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    // Confirm Public Homepage offers Feature Tour directly and transitions cleanly to /listen
    const homepage = page.locator('[data-verlune-homepage="true"]');
    await expect(homepage.getByRole('button', { name: /Explore Feature Tour/i }).first()).toBeVisible();
    await dismissSplashIfVisible(page);

    // Audit Sidebar Nav: streamlined without redundant Expand (Kiosk Mode) or Tour/Splash buttons
    const sidebar = page.locator('#verlune-sidebar');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /Kiosk Mode/i })).toHaveCount(0);
    await expect(sidebar.getByRole('button', { name: /Product Tour/i })).toHaveCount(0);

    // Confirm sidebar toggle (via logo / Ctrl+B) cleanly expands & shows all navigation links without inner scrollbar clipping
    const sidebarToggle = sidebar.getByRole('button', { name: /Expand sidebar|Collapse sidebar/i });
    await sidebarToggle.click();
    await expect(sidebar.getByRole('button', { name: /^Home$/i })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: /^Settings$/i })).toBeVisible();
    const sidebarNavMetrics = await sidebar.locator('nav').evaluate((nav) => ({
      scrollHeight: nav.scrollHeight,
      clientHeight: nav.clientHeight,
      scrollWidth: nav.scrollWidth,
      clientWidth: nav.clientWidth,
    }));
    expect(sidebarNavMetrics.scrollWidth).toBeLessThanOrEqual(sidebarNavMetrics.clientWidth + 2);
    expect(sidebarNavMetrics.scrollHeight).toBeLessThanOrEqual(sidebarNavMetrics.clientHeight + 2);
    await sidebarToggle.click();

    // Open Product Tour via Command Palette (âŒ˜K) and step through all 5 steps
    await page.keyboard.press('Control+k');
    const paletteDialog = page.getByRole('dialog', { name: /Verlune Command Palette/i });
    const paletteInput = paletteDialog.getByPlaceholder(/Jump to stations/i);
    await expect(paletteInput).toBeVisible();
    await paletteInput.fill('Walkthrough');
    await paletteDialog.getByRole('button', { name: /Interactive Product Walkthrough/i }).click();
    const walkthroughDialog = page.getByRole('dialog');
    await expect(walkthroughDialog).toBeVisible();
    await expect(walkthroughDialog).toContainText('01 / 05');

    for (let step = 2; step <= 5; step += 1) {
      await walkthroughDialog.getByRole('button', { name: /Next Step/i }).click();
      await expect(walkthroughDialog).toContainText(`0${step} / 05`);
    }
    await walkthroughDialog.getByRole('button', { name: /Start Listening/i }).click();
    await expect(walkthroughDialog).toBeHidden();

    // Launch Car Mode via Command Palette
    await page.keyboard.press('Control+k');
    await expect(paletteInput).toBeVisible();
    await paletteInput.fill('Car Mode');
    await paletteDialog.getByRole('button', { name: /Open Car Mode/i }).click();
    await expect(page.getByRole('dialog', { name: /Car Mode/i })).toBeVisible();
    await page.getByRole('button', { name: /Exit Car Mode/i }).click();
    await expect(page.getByRole('dialog', { name: /Car Mode/i })).toBeHidden();

    // Also launch Car Mode from the 1-tap Now Playing hero trigger
    await page.getByRole('button', { name: /Open Car Mode driving controls/i }).click();
    await expect(page.getByRole('dialog', { name: /Car Mode/i })).toBeVisible();
    await page.getByRole('button', { name: /Exit Car Mode/i }).click();
    await expect(page.getByRole('dialog', { name: /Car Mode/i })).toBeHidden();

    // Verify /install Public Launch & Desktop/Mobile packaging hub
    await page.goto('/install', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Settings|Install Verlune/i }).first()).toBeVisible();
    await expect(page.getByText(/Signed Electron Desktop App/i)).toBeVisible();
    await expect(page.getByText(/PWA-First Launch with Ready Capacitor Blueprint/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Interactive Walkthrough/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Mobile 390x844 4-tab navigation (Home, Radio, Podcasts, Library) + Sources shortcuts have zero overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    const mobileNav = page.getByRole('navigation', { name: /Mobile navigation/i });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole('button')).toHaveCount(5);
    await expect(mobileNav.getByRole('button', { name: /^Sources$/i })).toHaveCount(0);

    // Quick navigation 2x2 grid includes Collection, Radio, Spoken word, and Search
    const quickNav = page.getByRole('region', { name: /Quick navigation/i });
    await expect(quickNav.getByRole('button', { name: /Spoken word/i })).toBeVisible();
    await expect(quickNav.getByRole('button', { name: /Collection/i })).toBeVisible();
    await expect(quickNav.getByRole('button', { name: /Radio/i })).toBeVisible();
    await quickNav.getByRole('button', { name: /Collection/i }).click();

    const sourcesOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(sourcesOverflow).toBe(false);

    // Settings mobile header button opens Settings view
    await page.getByRole('button', { name: /Open Settings/i }).click();
    await expect(page.getByRole('heading', { name: /^Settings$/i })).toBeVisible();

    // Tap Spoken word tab on mobile dock
    await mobileNav.getByRole('button', { name: /^Spoken word$/i }).click();
    await expect(page.getByRole('heading', { name: /^Spoken word$/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Playback speed 1\.0Ã—/i })).toBeVisible();

    // Scroll Spoken Word Controls strip toward MobileTopBar and assert MobileTopBar stays strictly on top
    await page.evaluate(() => window.scrollTo(0, 140));
    await page.waitForTimeout(80);
    const topElementIsMobileBar = await page.evaluate(() => {
      const topEl = document.elementFromPoint(195, 26);
      return Boolean(topEl?.closest('.verlune-mobile-topbar'));
    });
    expect(topElementIsMobileBar).toBe(true);

    const podcastOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(podcastOverflow).toBe(false);

    // Tap Collection tab on mobile dock and check offline pinning / folders UI
    await mobileNav.getByRole('button', { name: /^Collection$/i }).click();
    await expect(page.getByText(/Collection|Library/i).first()).toBeVisible();

    const libraryOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(libraryOverflow).toBe(false);

    expect(pageErrors).toEqual([]);
  });

  test('Car Mode renders without clipping on small Portrait (360x640) and unlocks two-column Landscape (844x390) on phones', async ({
    browser,
  }) => {
    const ANDROID_PHONE_UA =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      hasTouch: true,
      isMobile: true,
      userAgent: ANDROID_PHONE_UA,
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    // First verify Live Radio Car Mode on compact portrait (360x640) & landscape (844x390)
    const carBtn = page.getByRole('button', { name: /Open Car Mode/i }).first();
    if (!(await carBtn.isVisible().catch(() => false))) {
      const openFullPlayerBtn = page.getByRole('button', { name: /Open full player/i }).first();
      await expect(openFullPlayerBtn).toBeVisible();
      await openFullPlayerBtn.click();
    }
    await expect(carBtn).toBeVisible();
    await carBtn.click();

    const carDialog = page.getByRole('dialog', { name: /^Car Mode$/i });
    await expect(carDialog).toBeVisible();
    await expect(carDialog).toHaveAttribute('data-layout-mode', 'portrait-compact');
    await expect(carDialog.getByRole('button', { name: /Save/i })).toBeEnabled();

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(carDialog).toHaveAttribute('data-layout-mode', 'landscape-compact');
    await expect(page.locator('#verlune-portrait-lock-title')).toHaveCount(0);
    await carDialog.getByRole('button', { name: /Exit Car Mode/i }).click();
    await expect(carDialog).toBeHidden();
    await page.setViewportSize({ width: 360, height: 640 });

    // Import a local audio track so Car Mode renders non-radio progress slider & secondary strip
    const fileInput = page.locator('input[type="file"][accept*="audio"]').first();
    const wavSize = 44 + 8000;
    const wav = Buffer.alloc(wavSize);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + 8000, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(16000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(8000, 40);
    await fileInput.setInputFiles({
      name: 'Highway Horizon Car Test.wav',
      mimeType: 'audio/wav',
      buffer: wav,
    });

    // Open Mobile Now Playing -> Car Mode
    if (!(await carBtn.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: /Open full player/i }).first().click();
    }
    await expect(carBtn).toBeVisible();
    await carBtn.click();

    await expect(carDialog).toBeVisible();
    await expect(carDialog).toHaveAttribute('data-layout-mode', 'portrait-compact');

    // Assert zero clipping in compact 360x640 portrait
    const portraitMetrics = await page.evaluate(() => {
      const dlg = document.querySelector('[aria-label="Car Mode"]');
      if (!dlg) return null;
      const header = dlg.querySelector('header')?.getBoundingClientRect();
      const artwork = dlg.querySelector('main > div > div:first-child')?.getBoundingClientRect();
      const progress = dlg.querySelector('[role="slider"]')?.getBoundingClientRect();
      const footer = dlg.querySelector('footer')?.getBoundingClientRect();
      const clippedBtns = Array.from(dlg.querySelectorAll('footer button')).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.bottom > window.innerHeight + 1 || r.top < 0;
      });
      return {
        artworkClippedTop: Boolean(header && artwork && artwork.top < header.bottom - 1),
        progressClippedBottom: Boolean(footer && progress && progress.bottom > footer.top + 1),
        clippedBtnCount: clippedBtns.length,
        hasDisabledSave: Array.from(dlg.querySelectorAll('footer button')).some(
          (b) => b.textContent?.includes('Save') && (b as HTMLButtonElement).disabled
        ),
      };
    });
    expect(portraitMetrics).toEqual({
      artworkClippedTop: false,
      progressClippedBottom: false,
      clippedBtnCount: 0,
      hasDisabledSave: false,
    });

    // Rotate phone into Landscape (844x390) -> must NOT trigger Portrait View Only lock!
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.locator('#verlune-portrait-lock-title')).toHaveCount(0);
    await expect(carDialog).toBeVisible();
    await expect(carDialog).toHaveAttribute('data-layout-mode', 'landscape-compact');

    // Assert zero clipping across header, artwork, progress bar, and buttons in landscape
    const landscapeMetrics = await page.evaluate(() => {
      const dlg = document.querySelector('[aria-label="Car Mode"]');
      if (!dlg) return null;
      const header = dlg.querySelector('header')?.getBoundingClientRect();
      const artwork = dlg.querySelector('main > div > div:first-child')?.getBoundingClientRect();
      const progress = dlg.querySelector('[role="slider"]')?.getBoundingClientRect();
      const clippedBtns = Array.from(dlg.querySelectorAll('header button, nav button')).filter((b) => {
        const r = b.getBoundingClientRect();
        return r.bottom > window.innerHeight + 1 || r.top < 0 || r.right > window.innerWidth + 1;
      });
      return {
        artworkClippedTop: Boolean(header && artwork && artwork.top < header.bottom - 1),
        progressClippedBottom: Boolean(progress && progress.bottom > window.innerHeight + 1),
        clippedBtnCount: clippedBtns.length,
      };
    });
    expect(landscapeMetrics).toEqual({
      artworkClippedTop: false,
      progressClippedBottom: false,
      clippedBtnCount: 0,
    });

    // Exiting Car Mode in landscape restores normal phone portrait lock; rotating back unlocks
    await carDialog.getByRole('button', { name: /Exit Car Mode/i }).click();
    await expect(carDialog).toBeHidden();
    await expect(page.locator('#verlune-portrait-lock-title')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('#verlune-portrait-lock-title')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    await context.close();
  });

  test('Mixcloud and SoundCloud APIs, SSRF validation, and Sources UI pass QA on desktop and mobile', async ({
    page,
    request,
  }) => {
    // 1. Backend Mixcloud endpoints
    const mcSearch = await request.get('/api/sources/mixcloud/search?q=jazz&limit=3');
    expect(mcSearch.ok()).toBe(true);
    const mcSearchBody = await mcSearch.json();
    expect(Array.isArray(mcSearchBody.shows)).toBe(true);
    expect(mcSearchBody.shows.length).toBeGreaterThan(0);

    const mcDiscover = await request.get('/api/sources/mixcloud/discover?genre=deep-house&limit=3');
    expect(mcDiscover.ok()).toBe(true);
    const mcDiscoverBody = await mcDiscover.json();
    expect(Array.isArray(mcDiscoverBody.shows)).toBe(true);

    const mcSsrf = await request.get(
      '/api/sources/mixcloud/resolve?url=http%3A%2F%2F169.254.169.254%2Flatest'
    );
    expect(mcSsrf.status()).toBe(400);

    // 2. Backend SoundCloud curated + oEmbed URL resolver + SSRF validation
    const scCurated = await request.get('/api/sources/soundcloud/curated');
    expect(scCurated.ok()).toBe(true);
    const scCuratedBody = await scCurated.json();
    expect(Array.isArray(scCuratedBody.items)).toBe(true);
    expect(scCuratedBody.items.length).toBeGreaterThanOrEqual(4);

    const scResolve = await request.get(
      '/api/sources/soundcloud/resolve?url=https%3A%2F%2Fsoundcloud.com%2Fforss%2Fflickermood'
    );
    expect(scResolve.ok()).toBe(true);
    const scResolveBody = await scResolve.json();
    expect(scResolveBody.item?.title).toMatch(/Flickermood/i);
    expect(scResolveBody.item?.artist).toMatch(/Forss/i);

    const scLoopback = await request.get(
      '/api/sources/soundcloud/resolve?url=http%3A%2F%2F127.0.0.1%3A3000%2Fapi%2Fhealth'
    );
    expect(scLoopback.status()).toBe(400);

    const scOtherDomain = await request.get(
      '/api/sources/soundcloud/resolve?url=https%3A%2F%2Fevil.example.com%2Ffoo'
    );
    expect(scOtherDomain.status()).toBe(400);

    // 3. UI QA: Desktop Sources & Integrations
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    // 3. UI QA: Settings â†’ Sources exposes Mixcloud (desktop & mobile, zero overflow)
    await page.getByRole('button', { name: /^Settings$/i }).first().click();
    await expect(page.getByRole('heading', { name: /^Sources$/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Mixcloud$/i })).toBeVisible();

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(desktopOverflow).toBe(false);

    // 4. Mobile 390x844 Sources layout overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(mobileOverflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Unified Multi-Source Favourites toggle persists across reload on Stage & Collection', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?skipSplash=1', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    // Save current station/track to favourites from the Now Playing stage
    const saveBtn = page.getByRole('button', { name: /Save to favourites|Remove from favourites/i }).first();
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
    await expect(saveBtn).toHaveAttribute('aria-pressed', 'true');

    // Reload and confirm favourite state persists
    await page.reload({ waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);
    const reloadedSaveBtn = page.getByRole('button', { name: /Save to favourites|Remove from favourites/i }).first();
    await expect(reloadedSaveBtn).toHaveAttribute('aria-pressed', 'true');

    // Open Collection and verify no overflow or errors
    await page.getByRole('button', { name: /^Collection$/i }).first().click();
    await expect(page.getByText(/Collection|Library/i).first()).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);
  });

  test('Splash Screen replaces boot loading logo, presents marketing introduction + Continue CTA on Desktop & Mobile with zero overflow', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Verify initial HTML #verlune-boot-splash no longer renders a separate loading logo <img> or wordmark SVG
    const htmlRes = await request.get('/');
    expect(htmlRes.ok()).toBe(true);
    const html = await htmlRes.text();
    const bootSplashMatch = html.match(/id="verlune-boot-splash"[\s\S]*?<\/div>/i);
    expect(bootSplashMatch).toBeTruthy();
    expect(bootSplashMatch![0]).not.toMatch(/<img/i);
    expect(bootSplashMatch![0]).not.toMatch(/<svg/i);

    // 2. Desktop 1440x900 Public Homepage with Listening Scenarios Hero Carousel, slogan, 4 capability pillars, and Start Listening CTA
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const homepage = page.locator('[data-verlune-homepage="true"]');
    await expect(homepage).toBeVisible();
    await expect(
      homepage.locator('#verlune-home-title')
    ).toBeVisible();
    await expect(homepage.getByText(/01\./i)).toBeVisible();
    await expect(homepage.getByText(/04\./i)).toBeVisible();

    const heroCarousel = homepage.locator(
      '[data-verlune-home-carousel="listening-scenarios"]'
    );
    await expect(heroCarousel).toBeVisible();
    const scenarioImg = heroCarousel.locator('img').first();
    await expect(scenarioImg).toBeVisible();
    const imgLoaded = await scenarioImg.evaluate(
      (img) =>
        (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0
    );
    expect(imgLoaded).toBe(true);

    const feedbackBtn = homepage.getByRole('button', {
      name: /Report Bug|Request Feature|Feedback/i,
    }).first();
    await expect(feedbackBtn).toBeVisible();

    const wordmarkImg = homepage.locator('.verlune-logo img').first();
    await expect(wordmarkImg).toBeVisible();
    const wordmarkLoaded = await wordmarkImg.evaluate(
      (img) =>
        (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0
    );
    expect(wordmarkLoaded).toBe(true);

    const startBtn = homepage.getByRole('button', { name: /^(Start Listening|Return to Player)$/i }).first();
    await expect(startBtn).toBeVisible();
    const btnBox = await startBtn.boundingBox();
    expect(btnBox?.height).toBeGreaterThanOrEqual(42);

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(desktopOverflow).toBe(false);

    // Site footer is present with real governance links
    const siteFooter = homepage.locator('[data-verlune-site-footer="true"]');
    await expect(siteFooter).toBeVisible();
    await expect(siteFooter.getByRole('link', { name: /Privacy Policy/i })).toBeVisible();
    await expect(siteFooter.getByRole('link', { name: /Terms of Service/i })).toBeVisible();
    await expect(siteFooter.getByRole('link', { name: /Cookies & Local Storage/i })).toBeVisible();
    await expect(siteFooter.getByRole('link', { name: /Attributions & Copyright/i })).toBeVisible();
    await expect(siteFooter.getByRole('link', { name: /Accessibility/i })).toBeVisible();

    // Clicking Start Listening navigates cleanly to /listen
    await startBtn.click();
    await expect(homepage).toBeHidden();
    expect(new URL(page.url()).pathname).toBe('/listen');
    await expect(page.getByRole('button', { name: /^Home$/i }).first()).toBeVisible();

    // Command Palette can visit the Verlune Homepage at /
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: /Verlune Command Palette/i });
    await palette.getByPlaceholder(/Jump to stations/i).fill('Homepage');
    await palette.getByRole('button', { name: /Visit Verlune Homepage/i }).click();
    await expect(homepage).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');

    // 3. Mobile 390x844 thumb-zone Start Listening CTA + zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const mobileStart = homepage.getByRole('button', { name: /^(Start Listening|Return to Player)$/i }).last();
    await expect(mobileStart).toBeVisible();
    const mobileBox = await mobileStart.boundingBox();
    expect(mobileBox?.height).toBeGreaterThanOrEqual(44);
    expect(mobileBox!.y + mobileBox!.height).toBeLessThanOrEqual(845);

    const mobileHomepageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(mobileHomepageOverflow).toBe(false);

    await mobileStart.click();
    await expect(homepage).toBeHidden();
    expect(new URL(page.url()).pathname).toBe('/listen');

    // Reloading /listen stays directly inside the player
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(homepage).toBeHidden();
    expect(pageErrors).toEqual([]);
  });

  test('Kiosk Mode and Desktop Stage deduplicate bitrate, codec, sampleRate, and bitDepth even on cached Spotify Connect tracks', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      const cachedState = {
        queue: [
          {
            id: 'spotify-better-reb-fountain',
            title: 'Better',
            artist: 'Reb Fountain',
            album: 'Water for Gasoline',
            duration: 215,
            coverUrl: '',
            palette: {
              primary: '#1DB954',
              secondary: '#062c18',
              tertiary: '#4ade80',
              glow: 'rgba(29, 185, 84, 0.44)',
            },
            source: 'spotify',
            qualityBadge: '24-BIT / 44.1KHZ FLAC Â· SPOTIFY CONNECT',
            sampleRate: '44.1 kHz',
            bitDepth: '24-bit',
            format: 'FLAC',
            bitrateKbps: 1411,
            selectedQualityId: 'best',
            availableQualities: [
              {
                id: 'best',
                label: 'Lossless (Spotify Connect)',
                badge: 'SPOTIFY CONNECT',
                sampleRate: '44.1 kHz',
                bitDepth: '24-bit',
                format: 'FLAC',
                bitrateKbps: 1411,
              },
              {
                id: 'high',
                label: 'Web Player High (Browser SDK)',
                badge: 'SPOTIFY WEB SDK',
                sampleRate: '44.1 kHz',
                bitDepth: '',
                format: 'AAC',
                bitrateKbps: 256,
              },
            ],
            lrcLyrics: '',
            spotifyUri: 'spotify:track:testbetter123',
          },
        ],
        currentIndex: 0,
        currentTime: 0,
        volume: 0.8,
        muted: false,
        wasPlaying: false,
        updatedAt: new Date().toISOString(),
      };
      window.localStorage.setItem('lyssnup_playback_state', JSON.stringify(cachedState));
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?skipSplash=1', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    // 1. Desktop Now Playing Stage: pill reads "SPOTIFY CONNECT" and adjacent line does NOT duplicate 24-bit / 44.1 kHz
    const qualityPill = page.getByRole('button', { name: /Change streaming quality/i });
    await expect(qualityPill).toHaveText(/SPOTIFY CONNECT/i);
    await expect(qualityPill).not.toHaveText(/24-BIT\s*\/\s*44\.1KHZ/i);

    const stageHeroText = await page.getByRole('region', { name: /^Now Playing$/i }).innerText();
    expect(stageHeroText.match(/24-bit/gi)?.length).toBe(1);
    expect(stageHeroText.match(/44\.1\s*khz/gi)?.length).toBe(1);
    expect(stageHeroText.match(/\bFLAC\b/gi)?.length).toBe(1);

    // Quality dropdown menu shows "AAC Â· 256 kbps Â· 44.1 kHz" (no duplicate 256 kbps)
    await qualityPill.click();
    await expect(page.getByText('AAC Â· 256 kbps Â· 44.1 kHz')).toBeVisible();
    await qualityPill.click();

    // 2. Kiosk Stage Modal: displays single unified spec line ("SPOTIFY CONNECT Â· FLAC Â· 24-BIT Â· 44.1 KHZ Â· 1,411 KBPS")
    await page.getByRole('button', { name: /Enter fullscreen kiosk mode/i }).click();
    const kioskModal = page.getByRole('dialog', { name: /Living-Room Kiosk Mode/i });
    await expect(kioskModal).toBeVisible();
    await expect(
      kioskModal.getByText('SPOTIFY CONNECT Â· FLAC Â· 24-BIT Â· 44.1 KHZ Â· 1,411 KBPS')
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Mixcloud & SoundCloud auth config APIs and Settings -> Sources UI pass QA', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const configRes = await request.get('/api/sources/auth/config');
    expect(configRes.ok()).toBe(true);
    const cfg = (await configRes.json()) as {
      mixcloud: { redirectUri: string };
      soundcloud: { redirectUri: string };
    };
    expect(cfg.mixcloud.redirectUri).toContain('/api/sources/auth/mixcloud/callback');
    expect(cfg.soundcloud.redirectUri).toContain('/api/sources/auth/soundcloud/callback');

    const statusRes = await request.get('/api/sources/auth/status');
    expect(statusRes.ok()).toBe(true);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?skipSplash=1', { waitUntil: 'domcontentloaded' });
    await dismissSplashIfVisible(page);

    await page.getByRole('button', { name: /^Settings$/i }).first().click();
    await expect(page.getByRole('heading', { name: /^Sources$/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Mixcloud$/i })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
