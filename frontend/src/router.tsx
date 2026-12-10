import { createBrowserRouter } from 'react-router'
import App from './App'
import BackingsPage from './routes/BackingsPage'
import HomePage from './routes/HomePage'
import NotFoundPage from './routes/NotFoundPage'
import TakePage from './routes/TakePage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'takes/:id', element: <TakePage /> },
      { path: 'backings', element: <BackingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
