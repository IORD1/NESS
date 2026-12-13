import React from 'react';
import './styles/splash.css';
import Button from "./ButtonMain";
import NessLoader from "./NessLoader";
import Panel from "./Panel";
import { useNessNavigate } from "@/lib/navigate";


const Splash = () => {
  const go = useNessNavigate();

  function openLogin(){
    go('/login');
  }

  return (
    <Panel className='splash'>
      <div id='splashlogo'>
        <NessLoader />
      </div>
      <div id='buttonSplashHolder'>
        <div id='splashtext'>Find the nest you deserve</div>
        <Button text={"Get Started"} onClick={() => openLogin()} />
      </div>
    </Panel>
  );
};

export default Splash;
