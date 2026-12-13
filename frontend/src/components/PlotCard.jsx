import React from 'react';

/**
 * A card in the results grid.
 *   span: "full" takes the whole row, "cell" takes one column of the grid
 *   action: something for the card's top-right corner (a switch, a button)
 */
const PlotCard = React.forwardRef(function PlotCard(
  { title, subtitle, span = 'full', index = 0, action, className = '', children },
  ref
) {
  return (
    <section ref={ref} className={`plotContainers plotContainers--${span} ness-rise ${className}`} style={{ '--i': index }}>
      <header className="plotContainers__head">
        <div className="plotContainers__titles">
          <h3 className="rankingHeading">{title}</h3>
          {subtitle && <p className="ness-sub">{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="plotContainers__body">{children}</div>
    </section>
  );
});

export default PlotCard;
