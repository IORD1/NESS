import { useEffect, useRef, useState } from 'react';
import keys from '@/lib/keys';

// Sign in with Google (Google Identity Services). Google's own script draws
// the button and, when someone signs in, hands back an ID token. The token
// goes to the backend (/api/v1/login/google), which checks it with Google and
// answers with a NESS login.
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

// The OAuth client id from Google Cloud Console: VITE_GOOGLE_CLIENT_ID in .env.
// It is not a secret. The backend needs the same value as GOOGLE_CLIENT_ID.
// (Only the id: this kind of sign-in uses no client secret, and a secret must
// never be given to the frontend, which ships to every browser.)
const CLIENT_ID = keys.googleClientId;

let scriptLoading = null;

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!scriptLoading) {
    scriptLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google.accounts.id);
        else reject(new Error('Google sign-in did not start'));
      };
      script.onerror = () => {
        // forget the attempt, so opening the screen again tries once more
        script.remove();
        scriptLoading = null;
        reject(new Error('Google sign-in could not be loaded'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptLoading;
}

// Google wants initialize() called once per page. Whichever screen is showing
// the button gets the result through `listener`.
let initialized = false;
let listener = null;

/**
 * Google's "Continue with Google" button. `onCredential` is called with the
 * ID token of whoever signs in.
 */
const GoogleSignInButton = ({ onCredential }) => {
  const holder = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    listener = onCredential;
    return () => {
      if (listener === onCredential) listener = null;
    };
  }, [onCredential]);

  useEffect(() => {
    if (!CLIENT_ID) {
      console.warn('Google sign-in is off: set VITE_GOOGLE_CLIENT_ID in frontend/.env and restart the dev server.');
      return undefined;
    }

    let gone = false;
    let observer = null;
    let drawnWidth = 0;

    loadGoogle()
      .then((google) => {
        if (gone || !holder.current) return;
        if (!initialized) {
          google.initialize({
            client_id: CLIENT_ID,
            callback: (response) => listener?.(response.credential),
          });
          initialized = true;
        }

        const draw = () => {
          // Google's button takes its width in pixels (400 at most), so it is
          // drawn again whenever the column it sits in changes width.
          const available = holder.current?.clientWidth;
          if (!available) return; // hidden while a sign-in is being checked
          const width = Math.min(400, Math.max(200, Math.floor(available)));
          if (width === drawnWidth) return;
          drawnWidth = width;
          google.renderButton(holder.current, {
            type: 'standard',
            theme: 'filled_black',
            size: 'large',
            shape: 'pill',
            text: 'continue_with',
            logo_alignment: 'left',
            width: String(width),
          });
        };

        draw();
        observer = new ResizeObserver(draw);
        observer.observe(holder.current);
      })
      .catch((error) => {
        console.error(error);
        if (!gone) setFailed(true);
      });

    return () => {
      gone = true;
      observer?.disconnect();
    };
  }, []);

  if (!CLIENT_ID) {
    return <p className='ness-sub'>Google sign-in isn&apos;t set up yet.</p>;
  }
  if (failed) {
    return (
      <p className='ness-sub'>
        Couldn&apos;t load Google sign-in. Check your connection, or an ad blocker may be stopping it.
      </p>
    );
  }
  return <div ref={holder} className='auth__google-button' />;
};

export default GoogleSignInButton;
