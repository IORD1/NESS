// PoiList.jsx
import React from 'react';
import poiImpCate from "./assests.json";

// Same colours the app has always used for these tags; each tag now keeps
// its colour instead of drawing a new random one on every render.
const backgroundColors = ["#ec3a5a", "#fb8231","#20bf6b","#349cdb","#3e6dd7","#8c59d0","#5f8670","#ef4040","#a367b1","#65b741","#b2533e"];

// The list has the same name under two ids (College/University); show it once.
const categories = poiImpCate.list.filter(
    (category, index, all) => all.findIndex((other) => other.name === category.name) === index
);

const PoiList = () => {
    return (
        <div id="poiList">
        <h2 className="rankingHeading">Amenities considered</h2>
        <ul>
            {categories.map((category, index) => (
            <li key={category.id} className="poiTag">
                <span
                    className="poiTag__dot"
                    style={{ backgroundColor: backgroundColors[index % backgroundColors.length] }}
                    aria-hidden="true"
                ></span>
                {category.name}
            </li>
            ))}
        </ul>
        </div>
    );
    };

    export default PoiList;
