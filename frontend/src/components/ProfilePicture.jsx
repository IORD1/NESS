import { useState } from 'react';
import { pictureAt } from '@/lib/session';

/**
 * The person's Google profile picture. Shows `children` instead (their
 * initial) when they have no picture or it cannot be loaded.
 *   size: the width it is drawn at, in CSS pixels
 */
const ProfilePicture = ({ src, size, children }) => {
  const [failedSrc, setFailedSrc] = useState(null);

  if (!src || failedSrc === src) return children;
  return (
    <img
      // twice the drawn size, so it stays sharp on high-density screens
      src={pictureAt(src, size * 2)}
      alt=''
      // Google's picture server can refuse a request that says which page it comes from
      referrerPolicy='no-referrer'
      draggable={false}
      onError={() => setFailedSrc(src)}
    />
  );
};

export default ProfilePicture;
