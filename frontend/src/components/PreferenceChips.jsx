import React from 'react';
import "./styles/preferences.css";
import { Bus, Circle, GraduationCap, IndianRupee, Leaf, ShieldPlus, Store, Ticket } from 'lucide-react';
import { PREFERENCES } from '@/lib/preferences';

// One icon per preference category (keyed by the category id in poiShort.json).
const ICONS = {
    1: ShieldPlus,      // Safety & Health
    2: GraduationCap,   // Education & Employment
    3: Bus,             // Transportation & Accessibility
    4: Ticket,          // Economy & Recreation
    5: Leaf,            // Environment & Infrastructure
    6: Store,           // Community & Services
    7: IndianRupee,     // Cost of Living & Rates
};

/**
 * The preference categories as chips. Tapping one adds it to the end of the
 * ranking, tapping it again takes it out.
 *   value:    the chosen category ids, most important first
 *   onChange: called with the new list
 *   riseFrom: where the chips start in the screen's entrance sequence
 */
const PreferenceChips = ({ value, onChange, disabled = false, riseFrom = 1 }) => {
    function toggle(id) {
        onChange(value.includes(id) ? value.filter((itemId) => itemId !== id) : [...value, id]);
    }

    return (
        <>
            {PREFERENCES.map((category, index) => {
                const rank = value.indexOf(category.id);
                const selected = rank !== -1;
                const Icon = ICONS[category.id] ?? Circle;
                return (
                    <button
                        type='button'
                        key={category.id}
                        className={`PreferencesChip ness-rise ${selected ? 'selected' : ''}`}
                        style={{ '--i': index + riseFrom }}
                        aria-pressed={selected}
                        disabled={disabled}
                        onClick={() => toggle(category.id)}
                    >
                        <span className='preferenceIcons' aria-hidden='true'>
                            <Icon size={22} strokeWidth={2.25} />
                        </span>
                        <span className='PreferencesChip__name'>{category.name}</span>
                        {selected && (
                            <span key={rank} className='PreferencesChip__rank' aria-label={`priority ${rank + 1}`}>
                                {rank + 1}
                            </span>
                        )}
                    </button>
                );
            })}
        </>
    );
};

export default PreferenceChips;
