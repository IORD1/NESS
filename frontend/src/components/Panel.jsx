import React, { useLayoutEffect, useRef, useState } from 'react';
import './styles/shell.css';
import artUrl from '../assets/nessProfile.webp';

// 1x1 transparent GIF: what the artwork <img> loads on phones, where the
// artwork is hidden, so they never download the real picture.
const EMPTY_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/**
 * The frame every pre-map screen shares: a light panel on the dark backdrop.
 * With `art`, the city artwork fills the left of the panel and the children
 * go in the column on the right; without it the children get the whole panel.
 */
const Panel = ({ art = false, className = '', children }) => {
  const imgRef = useRef(null);
  // "pending" until the picture has loaded; "instant" when it was already
  // cached at mount (no fade, so moving between screens does not flash).
  const [artState, setArtState] = useState('pending');

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 1) setArtState('instant');
  }, []);

  return (
    <div className='ness-screen'>
      <div className={`ness-panel ${className}`}>
        {art && (
          <div className='ness-panel__art' aria-hidden='true'>
            <picture>
              <source media='(min-width: 769px)' srcSet={artUrl} />
              <img
                ref={imgRef}
                src={EMPTY_PIXEL}
                alt=''
                className={artState === 'pending' ? '' : `is-${artState}`}
                onLoad={(e) => {
                  if (e.currentTarget.naturalWidth > 1) setArtState((s) => (s === 'pending' ? 'loaded' : s));
                }}
              />
            </picture>
          </div>
        )}
        {art ? <div className='ness-panel__side ness-scroll'>{children}</div> : children}
      </div>
    </div>
  );
};

export default Panel;
