/**
 * Конфигурация цифрового цветка (v2 — финальная с откалиброванными фото, подписями и голосовым).
 *
 * Лепестки идут начиная снизу-справа и ПРОТИВ часовой стрелки:
 * 0 (снизу-справа) -> 1 (справа) -> 2 (сверху-справа) ->
 * 3 (сверху-слева) -> 4 (слева) -> 5 (снизу-слева)
 */

export const CONFIG = {
  intro: {
    title: 'Загадай желание и подуй',
    subDefault: 'подуй прямо на огонёк — или удерживай экран',
    subMicReady: 'подуй прямо на огонёк',
    subCalibrating: 'слушаю тишину… секунду',
    subFallback: 'удерживай палец на экране, чтобы задуть огонёк',
  },

  petals: [
    {
      id: 0,
      date: '',
      caption: 'Ты первая, кто заставил меня полюбить звонки... Заставила♡',
      captionPosition: 'bottom',
      image: './assets/photo1.jpg',
      photo: {
        scale: 1.34,
        offsetX: 0.02,
        offsetY: 0.035,
        rotation: 11,
        edgeRefract: 0.42,
      },
      placeholderPalette: ['#1c1444', '#5b4bff', '#6dd5ff'],
    },
    {
      id: 1,
      date: '',
      caption: 'Ты написывала мне... И своего добилась. Дважды. Спасибо, милая',
      captionPosition: 'bottom',
      image: './assets/photo2.jpg',
      photo: {
        scale: 1.06,
        offsetX: -0.02,
        offsetY: 0,
        rotation: 0,
        edgeRefract: 0,
      },
      placeholderPalette: ['#181038', '#7c4dff', '#93c5fd'],
    },
    {
      id: 2,
      date: '',
      caption: ':)',
      captionPosition: 'bottom',
      image: './assets/photo3.jpg',
      photo: {
        scale: 0.58,
        offsetX: -0.03,
        offsetY: 0,
        rotation: 0,
        edgeRefract: 0.42,
      },
      placeholderPalette: ['#131b3f', '#4f46e5', '#7dd3fc'],
    },
    {
      id: 3,
      date: '',
      caption: 'Ты мило злишься <3',
      captionPosition: 'bottom',
      image: './assets/photo4.jpg',
      photo: {
        scale: 1.04,
        offsetX: 0.015,
        offsetY: 0,
        rotation: 0,
        edgeRefract: 0,
      },
      placeholderPalette: ['#211342', '#8b5cf6', '#a5b4fc'],
    },
    {
      id: 4,
      date: '',
      caption: 'Ты глупенькая, блин, класс',
      captionPosition: 'bottom',
      image: './assets/photo5.jpg',
      photo: {
        scale: 1.08,
        offsetX: 0,
        offsetY: 0,
        rotation: 0,
        edgeRefract: 0.42,
      },
      placeholderPalette: ['#101e40', '#6366f1', '#67e8f9'],
    },
    {
      id: 5,
      date: '',
      caption: 'И красивенькая, конечно^^ • любименькая фотка',
      captionPosition: 'bottom',
      image: './assets/photo6.jpg',
      photo: {
        scale: 1.36,
        offsetX: 0.1,
        offsetY: -0.03,
        rotation: 0,
        edgeRefract: 0.22,
      },
      placeholderPalette: ['#1b1140', '#9333ea', '#60a5fa'],
    },
  ],

  core: {
    title: 'С днём рождения ♡',
    text: 'Нажми, чтобы послушать',
    audioSrc: './assets/voice.ogg',
  },
};
