import React, { useEffect, useRef } from 'react';
import { ChevronUp, MapPin } from 'lucide-react';
import "./styles/MarkerList.css";
import { locationColor } from '@/lib/locationColors';

const MarkerList = (props) => {
  // action: something to sit at the end of the heading row (the profile button)
  // collapsed: only the heading shows (the card is minimized, see PickerCard)
  // pressToDrop: a pin is dropped by pressing and holding the map (on a phone),
  //   not by a click on it
  const { markers, selectedId, onSelect, action, collapsed = false, pressToDrop = false } = props;

  // A pin added to a list too long for its card: bring the new row into view.
  // The card grows first (see PickerCard); only a list it could not make room
  // for has anything to scroll.
  const list = useRef(null);
  const shownCount = useRef(markers.length);
  useEffect(() => {
    const added = markers.length > shownCount.current;
    shownCount.current = markers.length;
    if (!added) return undefined;
    const timer = setTimeout(() => {
      list.current?.scrollTo?.({ top: list.current.scrollHeight, behavior: 'smooth' });
    }, 320);
    return () => clearTimeout(timer);
  }, [markers.length]);

  return (
    <div id='markerListContainer'>
      <div className='markerListHead'>
        <h2>
          Locations selected
          <span className='markerCount' key={markers.length}>{markers.length}</span>
        </h2>
        {/* the rest of the card is one tap away */}
        {collapsed && <ChevronUp className='markerListHead__more' size={22} strokeWidth={2.6} aria-hidden='true' />}
        {action}
      </div>

      <div id='markerList' className='ness-scroll' ref={list} data-below-heading=''>
        {markers.length === 0 && (
          <div className='markerEmpty'>
            <MapPin size={28} strokeWidth={2.2} aria-hidden='true' />
            <p>{pressToDrop ? 'Press and hold the map to drop a pin' : 'Tap the map to drop a pin'}</p>
            <p className='ness-sub'>Pick two or more places to compare.</p>
          </div>
        )}

        {markers.map((marker, index) => (
          <button
            type='button'
            key={marker.id}
            className={`markers ${selectedId === marker.id ? 'markers--active' : ''}`}
            onClick={() => onSelect?.(marker)}
            title='Show on the map'
          >
            <div className='markerThumbnail'></div>
            <div className='markerNameContainer'>
              {marker.name == null
                ? <div className='markerName markerName--pending' aria-label='Finding the name'></div>
                : <div className='markerName'>{marker.name}</div>}
              <div className='markerCoordinates'>
                {(marker.lat).toFixed(5)}, {(marker.lng).toFixed(5)}
              </div>
            </div>
            {/* each location keeps its colour for as long as it keeps its place in the list */}
            <div className='markerIndex' style={{ color: locationColor(index) }} aria-hidden='true'>
              {index + 1}
            </div>
          </button>
        ))}

        {markers.length === 1 && (
          <div className='markerHint'>Add one more to compare</div>
        )}
      </div>
    </div>
  );
};

export default MarkerList;
