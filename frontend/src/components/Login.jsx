import React, {useState} from 'react';
import { Capacitor } from '@capacitor/core';
import './styles/Login.css';
import Button from "./ButtonMain";
import NessLoader from "./NessLoader";
import ButtonLight from './ButtonLight';
import Panel from './Panel';
import GoogleSignInButton from './GoogleSignInButton';
import { postJson } from '@/lib/api';
import { useNessNavigate } from '@/lib/navigate';

// False inside the Android app: Google refuses to sign people in from an app's
// embedded web view, so that build would need a native sign-in plugin.
const googleSignInSupported = !Capacitor.isNativePlatform();

// what to say for each way the backend can turn a Google sign-in down
const GOOGLE_ERRORS = {
    401: "Google couldn't confirm that sign-in. Please try again.",
    403: "That Google account has no verified email address.",
    409: "That email already belongs to an account linked to a different Google account.",
    503: "Google sign-in isn't available right now. Use your email and password instead.",
};

const Login = () => {
    const go = useNessNavigate();

    const [input, setInput] = useState({
        username: "",
        password: "",
      });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [shaking, setShaking] = useState(false);
    const [googleBusy, setGoogleBusy] = useState(false);
    const [googleError, setGoogleError] = useState("");

    // Called with Google's ID token once someone has picked their account. The
    // backend checks the token and answers with the same login a password gets.
    async function loginWithGoogle(credential) {
        if (busy || googleBusy) return;
        setGoogleBusy(true);
        setGoogleError("");
        setError("");
        try {
            const { ok, status, data } = await postJson('/api/v1/login/google', { credential }, { auth: false });

            if (ok && data.access_token) {
                localStorage.setItem("token", data.access_token);
                go('/preferences');
                return;
            }
            setGoogleError(GOOGLE_ERRORS[status] ?? "Google sign-in failed. Please try again.");
        } catch (err) {
            console.error("Google sign-in failed:", err);
            setGoogleError("Can't reach the server. Check your connection and try again.");
        } finally {
            setGoogleBusy(false);
        }
    }

    function fail(message) {
        setError(message);
        setShaking(true);
    }

    async function loginLocal(event) {
        event?.preventDefault();
        if (busy || googleBusy) return;
        if (!input.username.trim() || !input.password) {
            fail("Enter your username and password.");
            return;
        }

        setBusy(true);
        setError("");
        try {
            const { ok, status, data } = await postJson('/api/v1/login', {
                username: input.username,
                password: input.password
            }, { auth: false });

            if (ok && data.access_token) {
                localStorage.setItem("token", data.access_token);
                go('/preferences');
                return;
            }
            fail(status === 401
                ? "Username or password is incorrect."
                : "Login failed. Please try again.");
        } catch (err) {
            console.error("Login failed:", err);
            fail("Can't reach the server. Check your connection and try again.");
        } finally {
            setBusy(false);
        }
    }

    function redirectRegister() {
        go('/register');
    }

    return (
        <Panel art>
            <div id='loginLogo'>
                <NessLoader animate={false} />
            </div>

            <form id='loginButtons' className='auth' onSubmit={loginLocal} noValidate>
                <p id='loginText' className='ness-heading ness-rise' style={{ '--i': 0 }}>Login</p>

                {googleSignInSupported && (
                    <>
                        <div className='auth__google ness-rise' style={{ '--i': 1 }}>
                            {/* Google's button stays mounted while the backend checks the
                                sign-in; the app's own loading button stands in for it. */}
                            <div hidden={googleBusy}>
                                <GoogleSignInButton onCredential={loginWithGoogle} />
                            </div>
                            {googleBusy && <Button size='md' text={"Signing in"} loading />}
                            {googleError && <p className='ness-error' role='alert'>{googleError}</p>}
                        </div>

                        <div className='auth__divider ness-rise' style={{ '--i': 2 }} role='separator'>
                            <span>or</span>
                        </div>
                    </>
                )}

                <div className='ness-rise' style={{ '--i': 3 }}>
                    <div
                        className={shaking ? 'login ness-shake' : 'login'}
                        onAnimationEnd={() => setShaking(false)}
                    >
                        <input
                            className='ness-input user'
                            type="text"
                            name="username"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            placeholder="Email or username"
                            aria-label="Email or username"
                            aria-invalid={error ? true : undefined}
                            value={input.username}
                            onChange={(e) => { setInput({ ...input, username: e.target.value }); setError(""); }}
                        />
                        <input
                            className='ness-input user'
                            type="password"
                            name="password"
                            autoComplete="current-password"
                            placeholder="Password"
                            aria-label="Password"
                            aria-invalid={error ? true : undefined}
                            value={input.password}
                            onChange={(e) => { setInput({ ...input, password: e.target.value }); setError(""); }}
                        />
                        {error && <p className='ness-error' role='alert'>{error}</p>}
                    </div>
                </div>

                <div className='loginButton ness-rise' style={{ '--i': 4 }}>
                    <ButtonLight type='submit' size='md' text={busy ? "Logging in" : "Login"} loading={busy} />
                    <ButtonLight size='md' text={"Register"} onClick={() => redirectRegister()} />
                </div>
            </form>
        </Panel>
    );
};

export default Login;
