import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import type { ComponentType } from 'react';
import Layout from './components/Layout';
import { Toaster } from './components/ui';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Partners from './pages/Partners';
import Quotes from './pages/Quotes';
import QuoteEdit from './pages/QuoteEdit';
import Orders from './pages/Orders';
import OrderEdit from './pages/OrderEdit';
import Inventory from './pages/Inventory';
import VoucherEdit from './pages/VoucherEdit';
import Invoices from './pages/Invoices';
import InvoiceEdit from './pages/InvoiceEdit';
import TaxReport from './pages/TaxReport';
import SettingsPage from './pages/Settings';
import PrintPage from './pages/Print';
import UsersPage from './pages/Users';
import { SERVER_MODE } from './lib/store';

function K({ C }: { C: ComponentType }) {
  const loc = useLocation();
  return <C key={loc.pathname} />;
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/in/:type/:id" element={<PrintPage />} />
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="san-pham" element={<Products />} />
          <Route path="doi-tac" element={<Partners />} />
          <Route path="bao-gia" element={<Quotes />} />
          <Route path="bao-gia/:id" element={<K C={QuoteEdit} />} />
          <Route path="don-hang" element={<Orders />} />
          <Route path="don-hang/:id" element={<K C={OrderEdit} />} />
          <Route path="kho" element={<Inventory />} />
          <Route path="kho/:kind/:id" element={<K C={VoucherEdit} />} />
          <Route path="hoa-don/:dir" element={<K C={Invoices} />} />
          <Route path="hoa-don/:dir/:id" element={<K C={InvoiceEdit} />} />
          <Route path="thue" element={<TaxReport />} />
          <Route path="cai-dat" element={<SettingsPage />} />
          {SERVER_MODE && <Route path="nguoi-dung" element={<UsersPage />} />}
          <Route path="*" element={<Navigate to="/" />} />
        </Route>
      </Routes>
      <Toaster />
    </>
  );
}
