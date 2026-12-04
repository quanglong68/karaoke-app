import { BrowserRouter, Route, Routes } from 'react-router-dom';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';
import SoloGamePage from './pages/SoloGamePage';
import AdminPage from './pages/AdminPage';
import AdminLoginPage from './pages/AdminLoginPage';
import ServerSleepBanner from './components/ui/ServerSleepBanner';

function App() {
  return (
    <BrowserRouter>
      <ServerSleepBanner />
      <Routes>
        <Route path="/" element={<LobbyPage />} />
        <Route path="/room/:roomId" element={<GamePage />} />
        <Route path="/solo" element={<SoloGamePage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;