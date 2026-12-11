
import { Platform } from 'react-native';

// На компьютере используем localhost.
// На телефоне — локальный IP компьютера.
export const API_BASE_URL =
  Platform.OS === 'web'
    ? 'http://127.0.0.1:8000'
    : 'http://192.168.0.102:8000';
