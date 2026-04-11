import { createApp } from 'vue';
import Toast, { POSITION } from 'vue-toastification';
import App from './App.vue';
import 'vue-toastification/dist/index.css';
import './style.css';

createApp(App)
  .use(Toast, {
    position: POSITION.TOP_RIGHT,
    timeout: 2600,
    hideProgressBar: false,
    closeOnClick: true,
    pauseOnHover: true,
    draggable: true
  })
  .mount('#app');
