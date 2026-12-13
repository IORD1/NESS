import "./App.css";
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

import Splash from "./components/Splash";
import Login from "./components/Login";
import HomeScreen from "./components/HomeScreen";
import Preferences from "./components/Preferences";
import Register from "./components/Register";
import Profile from "./components/Profile";
import { Toaster } from "./components/ui/toaster";

function App() {
  return (
    <>
    <Router>
      <Routes>
        <Route path="/" element={<Splash />} />
        <Route path="/login" element={<Login />}/>
        <Route path="/preferences" element={<Preferences />}/>
        {/* The profile is a dialog over the map screen: both addresses show
            the map, and the map keeps its pins when the profile opens. */}
        <Route element={<HomeScreen />}>
          <Route path="/homescreen" element={null} />
          <Route path="/profile" element={<Profile />} />
        </Route>
        <Route path="/register" element={<Register />}/>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
    <Toaster />
    </>
  )
}


export default App;
