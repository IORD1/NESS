import React, { useEffect, useRef, useState } from 'react';
import "./styles/preferences.css";
import Button from "./ButtonMain";
import Panel from './Panel';
import PreferenceChips from './PreferenceChips';
import { PREFERENCES, knownPreferences } from '@/lib/preferences';
import { getJson, isSignedOut, postJson } from '@/lib/api';
import { useNessNavigate } from '@/lib/navigate';
import { readSession } from '@/lib/session';
import { useToast } from '@/components/ui/use-toast';

const Preferences = () => {
    const go = useNessNavigate();
    const { toast } = useToast();
    // Order matters: the backend gives the first pick the most weight.
    const [userPreferencesList, setUserPreferencesList] = useState([]);
    const [saving, setSaving] = useState(false);
    const touched = useRef(false);
    // Save waits for the saved preferences to arrive: saving an empty screen
    // before they do would wipe them.
    const [ready, setReady] = useState(() => !readSession());

    // Start from the preferences already saved on the account, unless the
    // person has begun choosing before they arrive.
    useEffect(() => {
        if (!readSession()) return undefined;
        let stale = false;
        getJson('/api/v1/users')
            .then(({ ok, data }) => {
                const saved = knownPreferences(data?.profile?.preferences);
                if (ok && !stale && !touched.current && saved.length > 0) setUserPreferencesList(saved);
            })
            .catch((err) => console.error("Could not load the saved preferences:", err))
            .finally(() => { if (!stale) setReady(true); });
        return () => { stale = true; };
    }, []);

    function choose(list) {
        touched.current = true;
        setUserPreferencesList(list);
    }

    async function submitPreferences(){
        if (saving) return;
        setSaving(true);
        const preferencesData = { list: userPreferencesList };
        const outcome = await postPrefrencesToBackend(preferencesData);
        if (outcome !== 'saved') {
            toast({
                title: "Preferences not saved",
                description: outcome === 'signed-out'
                    ? "Log in to save your preferences. The default weights will be used for now."
                    : "Couldn't reach the server, so your previous preferences stay in use.",
            });
        }
        go('/homescreen');
    }

    async function postPrefrencesToBackend(data) {
        try {
            const { ok, status } = await postJson('/receive_preferences', data);
            if (ok) return 'saved';
            return isSignedOut(status) ? 'signed-out' : 'failed';
        } catch (err) {
            console.error("Saving preferences failed:", err);
            return 'failed';
        }
    }

  return (
    <Panel art>
        <div id='PreferencesButtons'>
            <div className='ness-rise' style={{ '--i': 0 }}>
                <p id='PreferencesText' className='ness-heading'>Choose Preferences</p>
                <p className='ness-sub'>Tap in order of importance.</p>
            </div>

            <div id='preferncesContainer' className='ness-scroll' role='group' aria-label='Preferences'>
                <PreferenceChips value={userPreferencesList} onChange={choose} />
            </div>

            <div id='PreferencesButtonsCenter' className='ness-rise' style={{ '--i': PREFERENCES.length + 1 }}>
                <Button text={saving ? "Saving" : "Save"} loading={saving} disable={!ready} onClick={() => submitPreferences()} />
            </div>
        </div>
    </Panel>
  );
};

export default Preferences;
