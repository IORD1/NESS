import './styles/Loader.css';

/**
 * The "E" box from the logo, used as the app's spinner: its three bars
 * breathe one after another. `size` is the box width in px. Pass label={null}
 * when the text next to it already says what is loading.
 */
const Loader = ({ size = 96, label = "Loading" }) => {
  return (
        <div
          className='Loaderbox'
          style={{ '--loader-size': `${size}px` }}
          {...(label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true })}
        >
            <div className='Loaderrow'></div>
            <div className='Loaderrow'></div>
            <div className='Loaderrow'></div>
        </div>
  );
};

export default Loader;
