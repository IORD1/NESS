import React from 'react';
import './styles/ButtonMain.css';
import './styles/buttonlight.css';

/**
 * The light, outlined version of ButtonMain. Same sizes, same press.
 */
const ButtonLight = ({ text, disable, loading = false, size = "lg", onClick, style, className = "", type = "button", ...otherProps }) => {
  return (
    <button
      type={type}
      className={`ness-btn ness-btn--light ness-btn--${size} ${className}`}
      disabled={disable || loading}
      aria-busy={loading || undefined}
      onClick={onClick}
      style={style}
      {...otherProps}
    >
      {loading && (
        <span className="ness-btn__bars" aria-hidden="true"><i /><i /><i /></span>
      )}
      <span className="ness-btn__label">{text}</span>
    </button>
  );
};

export default ButtonLight;
