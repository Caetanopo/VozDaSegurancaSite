// Dados institucionais centralizados: altere aqui e o site inteiro é atualizado.
export const site = {
  name: 'Voz da Segurança',
  brand: 'VS Studio',
  url: 'https://vozdaseguranca.com.br',
  whatsapp: '5554981093915',
  whatsappDisplay: '(54) 98109-3915',
  email: 'vozdaseguranca@vozdaseguranca.com.br',
  address: {
    street: 'Rua Bento de Menezes',
    district: 'Vila Rodrigues',
    city: 'Passo Fundo',
    state: 'RS',
    zip: '99070-150',
  },
  radio: {
    stream: 'https://servidor29-2.brlogic.com:7152/live?identifier=site%20voz%20da%20seguran%C3%A7a&source=3260',
    metadata: 'https://public-player-widget.webradiosite.com/app/player/info/254111?hash=b4fcc44382f351c76539595826c40aadf751d6c8',
    page: 'https://vozseguranca.webradiosite.com/',
  },
  youtube: {
    channelId: 'UCZFhP6Qd1zJ3iGSNBZ8sH1w',
    droneVideoId: '7OkwqdyziKU',
  },
  social: {
    instagram: 'https://www.instagram.com/vozdaseguranca/',
    instagramCanal: 'https://www.instagram.com/canalvozdaseguranca/',
    facebook: 'https://www.facebook.com/vozdaseguranca',
    youtube: 'https://www.youtube.com/channel/UCZFhP6Qd1zJ3iGSNBZ8sH1w',
  },
  // ID do Google Analytics 4 (formato G-XXXXXXXXXX). Vazio = desativado.
  gaId: '',
} as const;

export const whatsappLink = (text: string) =>
  `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
