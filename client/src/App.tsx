import Crud from "./Crud";
import UserProfile from "./UserProfile";
import SignUp from "./SignUp";
import Login from "./Login";
import Dashboard from "./Dashboard";
import { useState, createContext } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import OnlineDashboard from "./OnlineDashboard";
import { MenuProvider } from "./MenuContext";
import AdminMenu from "./AdminMenu";

export const UserContext = createContext({
  user: {},
  setCurrentUser: {},
} as any);

function AppContent() {
  const location = useLocation();
  const isAdminMenu = location.pathname === "/admin/menu";
  return isAdminMenu ? null : <UserProfile />;
}

function App() {
  const [user, setUser] = useState({});

  const setCurrentUser = (value: {}) => {
    console.log(value);
    setUser(value);
  };

  const cvalue = {
    user,
    setCurrentUser,
  };

  return (
    <BrowserRouter>
      <UserContext.Provider value={cvalue}>
        <MenuProvider>
          <AppContent />
          <Routes>
            <Route element={<Crud />} path="/" />
            <Route element={<Crud />} path="/category/:categoryName" />
            <Route element={<Login />} path="/login" />
            <Route element={<SignUp />} path="/signup" />
            <Route element={<Dashboard />} path="/dashboard" />
            <Route element={<OnlineDashboard />} path="/online-dashboard" />
            <Route element={<AdminMenu />} path="/admin/menu" />
          </Routes>
        </MenuProvider>
      </UserContext.Provider>
    </BrowserRouter>
  );
}

export default App;
