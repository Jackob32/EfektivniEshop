import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Full from './containers/Full';

import Login from './views/Pages/Login';
import Page404 from './views/Pages/Page404';
import Page500 from './views/Pages/Page500';
import Register from './views/Pages/Register';

function App() {
    return (
        <BrowserRouter>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/404" element={<Page404 />} />
                <Route path="/500" element={<Page500 />} />
                <Route path="/*" element={<Full />} />
            </Routes>
        </BrowserRouter>
    );
}

export default App;
