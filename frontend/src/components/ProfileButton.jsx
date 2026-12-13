import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserRound } from 'lucide-react';
import { initialOf, readSession } from '@/lib/session';
import ProfilePicture from './ProfilePicture';
import './styles/profile.css';

/**
 * The round button that opens the profile over the map screen: the signed-in
 * person's Google picture or their initial, or a plain figure when nobody is
 * signed in.
 */
const ProfileButton = ({ className = '' }) => {
  const navigate = useNavigate();
  const [session] = useState(readSession);
  const signedIn = session && !session.expired;
  const initial = signedIn ? initialOf(session.username) : '';

  return (
    <button
      type='button'
      className={`profileButton ${className}`}
      // overMap: closing the profile steps back to the map it was opened from
      onClick={() => navigate('/profile', { state: { overMap: true } })}
      aria-label='Profile and past comparisons'
      title='Profile'
    >
      <ProfilePicture src={signedIn ? session.picture : null} size={44}>
        {initial || <UserRound size={20} strokeWidth={2.4} aria-hidden='true' />}
      </ProfilePicture>
    </button>
  );
};

export default ProfileButton;
