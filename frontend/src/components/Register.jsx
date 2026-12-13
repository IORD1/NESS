import "./styles/Login.css";
import "./styles/Register.css";
import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import Button from "./ButtonMain";
import ButtonLight from "./ButtonLight";
import NessLoader from "./NessLoader";
import Panel from "./Panel";
import { postJson } from "@/lib/api";
import { useNessNavigate } from "@/lib/navigate";

export default function Register() {
  const go = useNessNavigate();
  const [values, setValues] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: ""
  });

  const [submitted, setSubmitted] = useState(false);
  const [valid, setValid] = useState(false);
  const [busy, setBusy] = useState(false);
  // { field?: "email", message } from the backend or the network
  const [serverError, setServerError] = useState(null);
  const redirectTimer = useRef(null);

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setValues((values) => ({
      ...values,
      [name]: value
    }));
    setServerError(null);
  };

  useEffect(() => () => clearTimeout(redirectTimer.current), []);

  const email = values.email.trim();
  const errors = {
    firstName: values.firstName.trim() ? "" : "Please enter a first name",
    lastName: values.lastName.trim() ? "" : "Please enter a last name",
    email: !email
      ? "Please enter an email address"
      : /^\S+@\S+\.\S+$/.test(email)
        ? ""
        : "That doesn't look like an email address",
    password: values.password ? "" : "Please enter a password",
  };
  // Only show a field's message once the form has been submitted.
  const shown = (field) =>
    (serverError?.field === field && serverError.message) || (submitted && errors[field]) || "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    setServerError(null);
    if (busy || Object.values(errors).some(Boolean)) return;

    setBusy(true);
    try {
      const { ok, status, data } = await postJson('/api/v1/register', {
        username: values.email,
        password: values.password,
        // kept on the account so the profile page can greet the person by name
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim()
      }, { auth: false });

      if (ok && data.status == 201) {
        setValid(true);
        // let the welcome message be read, then on to login
        redirectTimer.current = setTimeout(() => go('/login'), 1600);
        return;
      }
      if (status === 409) {
        setServerError({ field: "email", message: "That email is already registered. Try logging in." });
      } else {
        setServerError({ message: "Registration failed. Please try again." });
      }
    } catch (err) {
      console.error("Registration failed:", err);
      setServerError({ message: "Can't reach the server. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  };

  const field = (name, props) => (
    <div className="register-field">
      <input
        className="ness-input form-field"
        name={name}
        value={values[name]}
        onChange={handleInputChange}
        aria-invalid={shown(name) ? true : undefined}
        aria-describedby={shown(name) ? `${name}-error` : undefined}
        {...props}
      />
      {shown(name) && (
        <span id={`${name}-error`} className="ness-error" role="alert">{shown(name)}</span>
      )}
    </div>
  );

  return (
    <Panel art>
      <div id="loginLogo">
        <NessLoader animate={false} />
      </div>

      {valid ? (
        <div className="auth">
          <div className="success-message" role="status">
            <span className="success-message__icon" aria-hidden="true"><Check size={22} strokeWidth={3} /></span>
            <h3>Welcome {values.firstName} {values.lastName}</h3>
            <div>Your registration was successful!</div>
            <div className="ness-sub">Taking you to login…</div>
          </div>
        </div>
      ) : (
        <form className="auth register-form" onSubmit={handleSubmit} noValidate>
          <p className="ness-heading ness-rise" style={{ "--i": 0 }}>Create your account</p>

          <div className="register-row ness-rise" style={{ "--i": 1 }}>
            {field("firstName", { type: "text", placeholder: "First Name", "aria-label": "First name", autoComplete: "given-name" })}
            {field("lastName", { type: "text", placeholder: "Last Name", "aria-label": "Last name", autoComplete: "family-name" })}
          </div>

          <div className="ness-rise" style={{ "--i": 2 }}>
            {field("email", { type: "email", placeholder: "Email", "aria-label": "Email", autoComplete: "email", autoCapitalize: "none", spellCheck: false })}
          </div>

          <div className="ness-rise" style={{ "--i": 3 }}>
            {field("password", { type: "password", placeholder: "Password", "aria-label": "Password", autoComplete: "new-password" })}
          </div>

          {serverError && !serverError.field && (
            <p className="ness-error" role="alert">{serverError.message}</p>
          )}

          <div className="ness-rise" style={{ "--i": 4 }}>
            <Button type="submit" text={busy ? "Registering" : "Register"} loading={busy} />
          </div>

          <div className="ness-rise" style={{ "--i": 5 }}>
            <ButtonLight size="md" text={"Back to login"} onClick={() => go('/login')} />
          </div>
        </form>
      )}
    </Panel>
  );
}
