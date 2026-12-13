import React from 'react';

import './styles/nessLoader.css';

/**
 * The NESS logo. With `animate` (the default) it builds itself: the box pops
 * in around the three bars of the "E", then the letters slide out from behind
 * them. Pass animate={false} for a logo that is simply there.
 */
const NessLoader = ({ animate = true }) => {
    return (
        <div id='loaderContainer'>
            <div
                id='logoBorder'
                className={animate ? 'ness-logo ness-logo--animate' : 'ness-logo'}
                role='img'
                aria-label='NESS'
            >
                <div className='logoLetter logoLetter--n' aria-hidden='true'><span>N</span></div>
                <div className='logoEHolder' aria-hidden='true'>
                    <div className='logoE'></div>
                    <div className='logoE'></div>
                    <div className='logoE'></div>
                </div>
                <div className='logoLetter' aria-hidden='true'><span>S</span></div>
                <div className='logoLetter logoLetter--last' aria-hidden='true'><span>S</span></div>
            </div>
        </div>
    );
};

export default NessLoader;
