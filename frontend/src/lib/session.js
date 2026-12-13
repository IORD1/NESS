/**
 * Who is signed in, read from the login token kept in this browser.
 * Returns null when there is no token, otherwise { username, picture, expired }.
 * `picture` is the Google profile picture of someone who signed in with Google.
 * (The token is only read here, not checked: the backend does that.)
 */
export function readSession() {
  const token = localStorage.getItem("token");
  if (!token) return null;
  try {
    // a JWT's middle part is its claims as base64url-encoded JSON
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    return {
      username: typeof claims.sub === "string" ? claims.sub : null,
      picture: typeof claims.picture === "string" ? claims.picture : null,
      expired: typeof claims.exp === "number" ? claims.exp * 1000 <= Date.now() : false,
    };
  } catch {
    return { username: null, picture: null, expired: false };
  }
}

/**
 * A Google profile picture at `size` pixels wide. Google hands them out 96px
 * wide, with the size at the end of the address ("...=s96-c"). Any other
 * address is returned as it is.
 */
export function pictureAt(url, size) {
  return typeof url === "string" ? url.replace(/=s\d+(-c)?$/, `=s${size}-c`) : url;
}

/** Forget the login kept in this browser. */
export function signOut() {
  localStorage.removeItem("token");
}

/** The letter shown in the avatar: the first letter or digit of a name or email. */
export function initialOf(name) {
  const match = String(name ?? "").match(/[\p{L}\p{N}]/u);
  return match ? match[0].toUpperCase() : "";
}
