import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, ChevronRight, History, LogOut, Trash2, UserRound, X } from 'lucide-react';
import ButtonMain from './ButtonMain';
import ButtonLight from './ButtonLight';
import PreferenceChips from './PreferenceChips';
import ProfilePicture from './ProfilePicture';
import fallbackThumbnail from './assests/markerThumbnail.png';
import { getJson, isSignedOut, postJson, requestJson } from '@/lib/api';
import { formatMonth, formatWhen, metres } from '@/lib/format';
import { useNessNavigate } from '@/lib/navigate';
import { knownPreferences } from '@/lib/preferences';
import { initialOf, readSession, signOut } from '@/lib/session';
import { useToast } from '@/components/ui/use-toast';
import './styles/profile.css';

// how many ranked places a card names before it says "+2 more"
const MAX_NAMED = 4;
// how long a delete button stays armed, waiting for the second tap
const ARMED_FOR = 3500;
// the closing animation (profile.css), after which the address changes
const CLOSE_MS = 170;

const sameList = (a, b) => a.length === b.length && a.every((item, at) => item === b[at]);

/** One past comparison: when, how far it searched, and who ranked where. */
function HistoryCard({ run, index, opening, armed, onOpen, onDelete }) {
  const ranking = Array.isArray(run.ranking) ? run.ranking : [];
  const named = ranking.slice(0, MAX_NAMED);
  const more = ranking.length - named.length;
  const when = formatWhen(run.createdAt) || 'Saved comparison';
  const radius = Number(run.radius);

  return (
    <li className={`historyCard ness-rise ${armed ? 'is-armed' : ''}`} style={{ '--i': Math.min(index, 8) + 1 }}>
      <button
        type='button'
        className='historyCard__open'
        onClick={onOpen}
        disabled={opening}
        aria-busy={opening || undefined}
        aria-label={`Open the comparison from ${when}: ${ranking.map((place) => place.name).join(', ')}`}
      >
        <span className='historyCard__thumb'>
          <img
            src={ranking[0]?.image || fallbackThumbnail}
            alt=''
            loading='lazy'
            onError={(e) => {
              if (!e.currentTarget.dataset.fallback) {
                e.currentTarget.dataset.fallback = '1';
                e.currentTarget.src = fallbackThumbnail;
              }
            }}
          />
        </span>
        <span className='historyCard__text'>
          <span className='historyCard__when'>{when}</span>
          <span className='historyCard__meta'>
            {ranking.length} {ranking.length === 1 ? 'place' : 'places'}
            {Number.isFinite(radius) && radius > 0 ? ` within ${metres.format(radius)} m` : ''}
          </span>
          <span className='historyCard__ranking'>
            {named.map((place, rank) => (
              <span className={`rankPill ${rank === 0 ? 'rankPill--top' : ''}`} key={`${place.name}-${rank}`}>
                <span className='rankPill__rank'>{rank + 1}</span>
                <span className='rankPill__name'>{place.name}</span>
                {place.score != null && Number.isFinite(Number(place.score)) && (
                  <span className='rankPill__score'>{Number(place.score).toFixed(1)}</span>
                )}
              </span>
            ))}
            {more > 0 && <span className='rankPill rankPill--more'>+{more} more</span>}
          </span>
        </span>
        <span className='historyCard__go' aria-hidden='true'>
          {opening
            ? <span className='ness-btn__bars'><i /><i /><i /></span>
            : <ChevronRight size={20} strokeWidth={2.6} />}
        </span>
      </button>
      <button
        type='button'
        className='historyCard__delete'
        onClick={onDelete}
        aria-label={armed ? 'Tap again to delete this comparison' : 'Delete this comparison'}
        title={armed ? undefined : 'Delete'}
      >
        {armed ? 'Delete?' : <Trash2 size={18} strokeWidth={2.3} aria-hidden='true' />}
      </button>
    </li>
  );
}

/**
 * The profile: who is signed in, their past comparisons and their
 * preferences. It opens over the map screen (it is a child route of it, see
 * App.jsx), so the map and its pins stay as they are underneath.
 */
const Profile = () => {
  const go = useNessNavigate();
  const navigate = useNavigate();
  const location = useLocation();
  // offered by the map screen: puts a saved comparison back on it
  const { showSavedRun } = useOutletContext() ?? {};
  const { toast } = useToast();
  const [session] = useState(readSession);

  const [open, setOpen] = useState(true);
  const closeTimer = useRef(null);
  // what had the focus when the profile opened: the button that opened it
  const [opener] = useState(() => document.activeElement);

  // loading | ready | error | signed-out | expired
  const [status, setStatus] = useState(session ? 'loading' : 'signed-out');
  const [account, setAccount] = useState(null);
  const [runs, setRuns] = useState([]);
  const [keeps, setKeeps] = useState(50);
  const [tab, setTab] = useState(location.state?.tab === 'preferences' ? 'preferences' : 'history');

  const [opening, setOpening] = useState(null);   // id of the run being opened
  const [armed, setArmed] = useState(null);       // id of the run whose delete is waiting for a second tap
  const armTimer = useRef(null);

  // preferences: what is saved on the account, and what the chips show
  const [savedPrefs, setSavedPrefs] = useState([]);
  const [draft, setDraft] = useState([]);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const [who, history] = await Promise.all([getJson('/api/v1/users'), getJson('/api/v1/runs')]);
      if (isSignedOut(who.status) || isSignedOut(history.status)) {
        setStatus('expired');
        return;
      }
      if (!history.ok) {
        setStatus('error');
        return;
      }
      const profile = who.ok ? who.data.profile ?? null : null;
      const saved = knownPreferences(profile?.preferences);
      setAccount(profile);
      setSavedPrefs(saved);
      setDraft(saved);
      setRuns(Array.isArray(history.data.runs) ? history.data.runs : []);
      setKeeps(Number(history.data.keeps) || 50);
      setStatus('ready');
    } catch (error) {
      console.error('Could not load the profile:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  useEffect(() => () => {
    clearTimeout(armTimer.current);
    clearTimeout(closeTimer.current);
  }, []);

  // Close: let the closing animation play, then leave the /profile address.
  function close() {
    // several things can ask at once (Esc is heard twice, see below): leave once
    if (closeTimer.current != null) return;
    setOpen(false);
    closeTimer.current = setTimeout(() => {
      // opened from the map: step back to it. Opened by its address: go to the map.
      if (location.state?.overMap) navigate(-1);
      else navigate('/homescreen', { replace: true });
    }, CLOSE_MS);
  }

  function logOut() {
    signOut();
    go('/login', { replace: true });
  }

  async function openRun(id) {
    if (opening) return;
    setOpening(id);
    try {
      const { ok, status: code, data } = await getJson(`/api/v1/runs/${id}`);
      if (ok && Array.isArray(data.run?.result?.results) && data.run.result.results.length > 0) {
        showSavedRun?.(data.run);
        close();
        return;
      }
      if (isSignedOut(code)) {
        setStatus('expired');
        return;
      }
      if (code === 404) {
        setRuns((list) => list.filter((run) => run.id !== id));
        toast({ title: 'That comparison is no longer saved' });
        return;
      }
      throw new Error(`The run answered ${code}`);
    } catch (error) {
      console.error('Could not open the comparison:', error);
      toast({
        variant: 'destructive',
        title: "Couldn't open that comparison",
        description: 'Check your connection and try again.',
      });
    } finally {
      setOpening(null);
    }
  }

  // First tap arms the button (it turns red and asks), the second one deletes.
  function askDelete(id) {
    clearTimeout(armTimer.current);
    if (armed !== id) {
      setArmed(id);
      armTimer.current = setTimeout(() => setArmed(null), ARMED_FOR);
      return;
    }
    setArmed(null);
    deleteRun(id);
  }

  async function deleteRun(id) {
    const removed = runs.find((run) => run.id === id);
    setRuns((list) => list.filter((run) => run.id !== id));
    try {
      const { ok, status: code } = await requestJson('DELETE', `/api/v1/runs/${id}`);
      if (ok || code === 404) return;
      if (isSignedOut(code)) {
        setStatus('expired');
        return;
      }
      throw new Error(`Delete answered ${code}`);
    } catch (error) {
      console.error('Could not delete the comparison:', error);
      // it was taken off the list straight away: put it back where it was
      if (removed) {
        setRuns((list) => (list.some((run) => run.id === id)
          ? list
          : [...list, removed].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))));
      }
      toast({
        variant: 'destructive',
        title: "Couldn't delete that comparison",
        description: 'Check your connection and try again.',
      });
    }
  }

  async function savePreferences() {
    if (savingPrefs) return;
    setSavingPrefs(true);
    try {
      const { ok, status: code, data } = await postJson('/receive_preferences', { list: draft });
      if (ok) {
        const saved = knownPreferences(data.preferences ?? draft);
        setSavedPrefs(saved);
        setDraft(saved);
        toast({ title: 'Preferences saved', description: 'Your next comparison will be scored with them.' });
        return;
      }
      if (isSignedOut(code)) {
        setStatus('expired');
        return;
      }
      throw new Error(`Saving preferences answered ${code}`);
    } catch (error) {
      console.error('Could not save the preferences:', error);
      toast({
        variant: 'destructive',
        title: "Couldn't save your preferences",
        description: 'Check your connection and try again.',
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  const gate = status === 'signed-out' || status === 'expired';
  const fullName = [account?.firstName, account?.lastName]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(' ');
  const username = account?.username ?? session?.username ?? '';
  const joined = formatMonth(account?.joined);
  const dirty = !sameList(draft, savedPrefs);

  const tabs = [
    { id: 'history', label: 'Past comparisons', count: status === 'ready' ? runs.length : null },
    { id: 'preferences', label: 'Preferences', count: null },
  ];

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className='profileOverlay' />
        <Dialog.Content
          className={`profileDialog ${gate ? 'profileDialog--gate' : ''}`}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            // keep the focus on the dialog itself instead of ringing its first button
            event.preventDefault();
            event.currentTarget.focus();
          }}
          onKeyDown={(event) => {
            // Esc closes the profile even while a toast is up (on its own the
            // first Esc would only dismiss the toast)
            if (event.key === 'Escape') close();
          }}
          onCloseAutoFocus={(event) => {
            // hand the focus back to the button that opened the profile, if it is still there
            event.preventDefault();
            if (opener?.isConnected) opener.focus?.();
          }}
          onPointerDownOutside={(event) => {
            // a toast sits outside the dialog: using it must not close the profile
            if (event.target?.closest?.('[data-ness-toasts]')) event.preventDefault();
          }}
        >
          {gate ? (
            // ---- nobody signed in -------------------------------------------
            <div className='profileGate'>
              <UserRound size={40} strokeWidth={2.2} aria-hidden='true' />
              <Dialog.Title className='profileGate__title'>
                {status === 'expired' ? 'Your session has ended' : "You're not signed in"}
              </Dialog.Title>
              <p className='profileGate__text'>
                Log in to see your past comparisons and change your preferences.
              </p>
              <div className='profileGate__actions'>
                <ButtonMain size='md' text='Log in' onClick={() => go('/login')} />
                <ButtonLight size='md' text='Back to map' onClick={close} />
              </div>
            </div>
          ) : (
            <>
              <aside className='profile__side'>
                <div className='profile__who'>
                  <div className='profile__avatar' aria-hidden='true'>
                    <ProfilePicture src={account?.picture ?? session?.picture} size={96}>
                      <span>{initialOf(fullName || username) || '?'}</span>
                    </ProfilePicture>
                  </div>
                  <div className='profile__id ness-rise' style={{ '--i': 1 }}>
                    <Dialog.Title className='profile__name'>{fullName || username || 'Your profile'}</Dialog.Title>
                    {fullName && username && <p className='profile__email'>{username}</p>}
                    {joined && <p className='profile__joined'>Member since {joined}</p>}
                  </div>
                </div>

                <div className='profile__actions ness-rise' style={{ '--i': 2 }}>
                  <ButtonLight
                    size='md'
                    className='profile__logout'
                    text={<><LogOut size={16} strokeWidth={2.8} aria-hidden='true' />Log out</>}
                    onClick={logOut}
                  />
                </div>
              </aside>

              <section className='profile__main'>
                <div className='profile__head'>
                  <div className='segmented segmented--lg' role='group' aria-label='What the profile shows'>
                    {tabs.map((option) => (
                      <button
                        key={option.id}
                        type='button'
                        className={`segmented__option ${tab === option.id ? 'is-on' : ''}`}
                        aria-pressed={tab === option.id}
                        onClick={() => setTab(option.id)}
                      >
                        {option.label}
                        {option.count != null && <span className='segmented__count'>{option.count}</span>}
                      </button>
                    ))}
                  </div>
                </div>

                <div className='profile__body ness-scroll'>
                  {status === 'loading' && (
                    <ul className='historyGrid' role='status' aria-label='Loading your profile'>
                      {[0, 1, 2, 3].map((n) => (
                        <li className='historyCard historyCard--loading' key={n}>
                          <span /><div><span /><span /><span /></div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {status === 'error' && (
                    <div className='historyEmpty' role='alert'>
                      <AlertTriangle size={28} strokeWidth={2.2} aria-hidden='true' />
                      <p className='historyEmpty__title'>Your profile didn&apos;t load</p>
                      <p className='ness-sub'>Check your connection, then try again.</p>
                      <ButtonLight size='md' text='Try again' onClick={load} />
                    </div>
                  )}

                  {status === 'ready' && tab === 'history' && (
                    runs.length === 0 ? (
                      <div className='historyEmpty'>
                        <History size={28} strokeWidth={2.2} aria-hidden='true' />
                        <p className='historyEmpty__title'>No comparisons yet</p>
                        <p className='ness-sub'>Compare two or more places and the results are kept here.</p>
                        <ButtonLight size='md' text='Start comparing' onClick={close} />
                      </div>
                    ) : (
                      <>
                        <p className='historyNote ness-sub ness-rise'>
                          Open one to see its full results again. Your latest {keeps} are kept.
                        </p>
                        <ul className='historyGrid'>
                          {runs.map((run, index) => (
                            <HistoryCard
                              key={run.id}
                              run={run}
                              index={index}
                              opening={opening === run.id}
                              armed={armed === run.id}
                              onOpen={() => openRun(run.id)}
                              onDelete={() => askDelete(run.id)}
                            />
                          ))}
                        </ul>
                      </>
                    )
                  )}

                  {status === 'ready' && tab === 'preferences' && (
                    <div className='prefsEditor'>
                      <p className='ness-sub ness-rise'>
                        Tap in order of importance. Your next comparison is scored with these;
                        past comparisons keep the scores they had.
                      </p>
                      <div className='prefsEditor__chips' role='group' aria-label='Preferences'>
                        <PreferenceChips value={draft} onChange={setDraft} disabled={savingPrefs} />
                      </div>
                      <div className='prefsEditor__bar ness-rise' style={{ '--i': 8 }}>
                        <p className={`prefsEditor__state ${dirty ? 'is-dirty' : ''}`} role='status'>
                          {dirty
                            ? 'Not saved yet'
                            : savedPrefs.length > 0
                              ? 'Saved'
                              : 'Nothing chosen: the default weights are used'}
                        </p>
                        <ButtonLight
                          size='md'
                          text='Clear'
                          disable={draft.length === 0 || savingPrefs}
                          onClick={() => setDraft([])}
                        />
                        <ButtonMain
                          size='md'
                          text={savingPrefs ? 'Saving' : 'Save'}
                          loading={savingPrefs}
                          disable={!dirty}
                          onClick={savePreferences}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          <Dialog.Close asChild>
            <button type='button' className='profileClose' aria-label='Close profile' title='Close'>
              <X size={20} strokeWidth={2.6} aria-hidden='true' />
            </button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default Profile;
