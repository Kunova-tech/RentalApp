// All on-screen text, in English and Chinese.
// Add new keys to both languages so nothing shows up blank.
export const translations = {
  en: {
    'lang.switch': 'Language',

    'login.title': 'Rental Management System',
    'login.subtitle': ['Equipment', 'Agreement', 'Inventory', 'Tracking'],
    'login.username': 'Username',
    'login.password': 'Password',
    'login.showPassword': 'Show password',
    'login.hidePassword': 'Hide password',
    'login.remember': 'Remember me',
    'login.forgot': 'Forgot Password?',
    'login.submit': 'Login',
    'login.help': 'Help Center',
    'login.copyright': 'Rental Management System',
    'login.privacy': 'Privacy',
    'login.terms': 'Terms',
    'login.contact': 'Contact',
  },
  zh: {
    'lang.switch': '语言',

    'login.title': '租赁管理系统',
    'login.subtitle': ['设备', '合同', '库存', '追踪'],
    'login.username': '用户名',
    'login.password': '密码',
    'login.showPassword': '显示密码',
    'login.hidePassword': '隐藏密码',
    'login.remember': '记住我',
    'login.forgot': '忘记密码？',
    'login.submit': '登录',
    'login.help': '帮助中心',
    'login.copyright': '租赁管理系统',
    'login.privacy': '隐私政策',
    'login.terms': '使用条款',
    'login.contact': '联系我们',
  },
}

export const LANGUAGES = [
  { code: 'en', label: 'EN', htmlLang: 'en' },
  { code: 'zh', label: '中文', htmlLang: 'zh-CN' },
]
