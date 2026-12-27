// Per-library config loader (ES module).
//
// Flow:
//   1. Import auth/db/libraryOverride from firebase-init.js.
//   2. If auth or db is null (public tool), set LIBRARY_CONFIG = null,
//      dispatch 'library-config-ready', and stop. Nothing else happens.
//   3. Otherwise, derive libraryId from the hostname (or from the
//      ?library= override on localhost).
//   4. Try to read libraries-public/<libraryId> first. If it exists this
//      is an unauthenticated branded instance — dispatch
//      'library-config-ready' with LIBRARY_REQUIRES_AUTH = false. No
//      login modal is ever shown.
//   5. If libraries-public has no doc for this id, this is a gated
//      instance. Set LIBRARY_REQUIRES_AUTH = true and watch auth state:
//        - If a user is already signed in (persisted session), go
//          directly to step 6.
//        - Otherwise dispatch 'library-config-needs-auth' so auth.js can
//          open the login modal.
//   6. Once the user is signed in, fetch libraries/<libraryId>. On
//      success dispatch 'library-config-ready'. On failure dispatch
//      'library-config-failed' with the error on event.detail.

import { auth, db, libraryOverride } from './firebase-init.js';

function deriveLibraryId(hostname) {
  // "sanrafael.booklister.org" -> "sanrafael"
  const parts = (hostname || '').split('.');
  return parts[0] || null;
}

// A tri-fold logo is a file named like the library's logo with "-trifold"
// before the extension ("logo.png" -> "logo-trifold.png"). Nobody has to say
// there is one: this asks the site, and puts its path on the config as
// brandingImagePathTrifold, which app.js reads. That field is never read
// from Firestore. Without the file, or if the answer is slow or fails, the
// config has no such path and the tri-fold shows the bifold logo, fitted.
const TRIFOLD_LOGO_TIMEOUT_MS = 3000;
async function findTrifoldLogo(config) {
  delete config.brandingImagePathTrifold;
  const logo = config.brandingImagePath;
  if (typeof logo !== 'string' || !/\.[a-z0-9]+$/i.test(logo)) return;
  const path = logo.replace(/(\.[a-z0-9]+)$/i, '-trifold$1');
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), TRIFOLD_LOGO_TIMEOUT_MS);
  try {
    // HEAD: only whether it is there, not the image itself. The type is
    // checked in case a host answers a missing file with a page.
    const res = await fetch(path, { method: 'HEAD', signal: giveUp.signal });
    if (res.ok && /^image\//.test(res.headers.get('content-type') || '')) config.brandingImagePathTrifold = path;
  } catch (err) {
    console.warn('[library-config] could not look for a tri-fold logo:', err);
  } finally {
    clearTimeout(timer);
  }
}

function dispatch(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

(async function initLibraryConfig() {
  // Public tool: fire the ready event with a null config so any listeners
  // can continue with their default behavior. This is the no-op path.
  if (!auth || !db) {
    window.LIBRARY_CONFIG = null;
    window.LIBRARY_REQUIRES_AUTH = false;
    dispatch('library-config-ready', { config: null });
    return;
  }

  // Branded instance: pull in Firestore + Auth helpers from the CDN. These
  // imports only happen on branded hosts so the public tool never fetches
  // a single byte of Firebase SDK code.
  const { doc, getDoc } = await import(
    'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'
  );
  const { onAuthStateChanged, signOut } = await import(
    'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'
  );

  const libraryId = libraryOverride || deriveLibraryId(window.location.hostname);
  window.LIBRARY_ID = libraryId;

  if (!libraryId) {
    dispatch('library-config-failed', {
      error: new Error('Could not determine library ID from hostname or override.')
    });
    return;
  }

  // Fetch the gated config. Called after sign-in completes (or on page
  // load if the user already has a persisted session). Also reads the
  // current user's memberships doc so the main tool can show role-aware
  // UI (e.g. the Admin link in the header, visible only to library admins).
  async function loadGatedConfig() {
    try {
      const snap = await getDoc(doc(db, 'libraries', libraryId));
      if (!snap.exists()) {
        dispatch('library-config-failed', {
          error: new Error('Library config not found for "' + libraryId + '".')
        });
        return;
      }
      const config = snap.data();
      const logoLookup = findTrifoldLogo(config);

      // Best-effort: read the signed-in user's own memberships doc to
      // surface their role. Permission-denied or missing doc both fall
      // back to 'staff' silently — the Admin link just won't appear, but
      // the tool still loads.
      window.LIBRARY_USER_ROLE = 'staff';
      try {
        const currentUser = auth.currentUser;
        if (currentUser) {
          const memSnap = await getDoc(
            doc(db, 'memberships', currentUser.uid)
          );
          if (memSnap.exists()) {
            const data = memSnap.data();
            if (data && data.role === 'admin') {
              window.LIBRARY_USER_ROLE = 'admin';
            }
          }
        }
      } catch (roleErr) {
        console.warn('[library-config] could not read own membership:', roleErr);
      }

      await logoLookup;
      window.LIBRARY_CONFIG = config;
      dispatch('library-config-ready', {
        config,
        role: window.LIBRARY_USER_ROLE
      });
    } catch (err) {
      // A signed-in user who isn't a member of this library gets
      // permission-denied from the libraries/<id> read (the rules allow
      // only members or super-admins). Don't leave them holding a session
      // on a library they can't use: sign them out so the login modal is
      // the only state, and so a retry is a fresh sign-in that re-fires
      // onAuthStateChanged. Without this, re-submitting the already
      // signed-in credentials resolves with no auth-state change, the
      // modal hides, and nothing re-reveals it, stranding the page on a
      // hidden body with no way back. Only permission-denied triggers the
      // sign-out; transient errors (network, unavailable) leave a
      // legitimately authorized user's session intact.
      if (err && err.code === 'permission-denied') {
        try {
          await signOut(auth);
        } catch (signOutErr) {
          console.warn(
            '[library-config] sign-out after unauthorized library access failed:',
            signOutErr
          );
        }
      }
      dispatch('library-config-failed', { error: err });
    }
  }

  // Try libraries-public/<id> first. This is the unauthenticated path.
  try {
    const publicSnap = await getDoc(doc(db, 'libraries-public', libraryId));
    if (publicSnap.exists()) {
      const config = publicSnap.data();
      await findTrifoldLogo(config);
      window.LIBRARY_CONFIG = config;
      window.LIBRARY_REQUIRES_AUTH = false;
      dispatch('library-config-ready', { config });
      return;
    }
  } catch (err) {
    // Only fall through to the gated path on permission-denied — that
    // just means this library isn't in the public collection. Any other
    // throw (unavailable, deadline-exceeded, generic network failure) is
    // a transport problem: a PUBLIC branded instance hitting a blip here
    // would otherwise drop its users into a login modal that no
    // credentials can satisfy. Note a missing doc does NOT throw — it
    // returns exists() === false above — so transport errors are the
    // only thing besides permissions that lands in this catch.
    if (err && err.code === 'permission-denied') {
      console.warn(
        '[library-config] libraries-public read permission-denied, falling through to gated path:',
        err
      );
    } else {
      dispatch('library-config-failed', { error: err });
      return;
    }
  }

  // Gated path: show the login modal or use a persisted session.
  window.LIBRARY_REQUIRES_AUTH = true;

  // onAuthStateChanged fires once immediately with the current user (which
  // may be null), and again whenever auth state changes. This lets us
  // handle persisted sessions from a prior visit without forcing the
  // user to sign in again.
  let firstAuthCallback = true;
  onAuthStateChanged(auth, async (user) => {
    // Capture and clear the first-callback flag synchronously, before any
    // await. loadGatedConfig() may sign an unauthorized user out, which
    // re-fires this listener with user=null; if the flag were still true
    // at that point, the re-entrant null callback would spuriously
    // dispatch 'library-config-needs-auth' (opening a clean modal) on top
    // of the 'library-config-failed' the sign-out path is about to send.
    const wasFirstCallback = firstAuthCallback;
    firstAuthCallback = false;
    if (user) {
      // Signed in — either persisted or a fresh sign-in from auth.js.
      await loadGatedConfig();
    } else if (wasFirstCallback) {
      // First callback with no user: prompt auth.js to open the modal.
      dispatch('library-config-needs-auth', { libraryId });
    }
  });
})();
