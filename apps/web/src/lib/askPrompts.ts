import type { AskSeed } from '@/components/AskPanel';

// 展示的文字就是发送的内容。盘、宫位和时间作为单独的上下文传递。
const questions: Record<string, string[]> = {
  overview: ['我身上最突出的优点是什么？', '我容易在哪件事上想太多？', '今年最值得留意什么？'],
  career: ['我适合什么样的工作环境？', '我更适合带团队还是做专家？', '想换工作，有什么要留意的？'],
  love: ['我喜欢的人，和适合我的人一样吗？', '我在感情里最容易误会什么？', '闹别扭的时候，怎么开口好？'],
  wealth: ['我的钱通常花在哪儿了？', '我更擅长赚钱还是存钱？', '哪种消费最容易让我冲动？'],
  personality: ['别人对我的第一印象准吗？', '我身上有什么隐藏天赋？', '我容易跟自己较什么劲？'],
  health: ['忙起来我容易忽略什么？', '怎么安排休息更适合我？'],
  family: ['我和手足相处有什么特点？', '家人之间怎么把话说开？'],
  children: ['我会是哪种类型的家长？', '我跟孩子沟通容易卡在哪儿？'],
  move: ['我适合去外地发展吗？', '到了新环境，怎么打开局面？'],
  friends: ['什么样的朋友和我最合拍？', '和朋友共事，怎么把握分寸？'],
  home: ['什么样的住处让我更自在？', '换个生活环境会适合我吗？'],
  spirit: ['什么事能让我真的放松？', '我为什么总是闲不下来？'],
  parents: ['我和父母最像的地方是什么？', '跟长辈意见不同，怎么聊？'],
  liunian: ['今年的主线是什么？', '今年工作上有哪些新变化？', '今年的人际关系要留意什么？'],
  daxian: ['这十年的主线是什么？', '这步大限和上一步有什么不同？'],
};

export function askPrompts(seed: Omit<AskSeed, 'id'>, lang: 'zh' | 'en'): string[] {
  if (lang === 'en') return [seed.question || 'What stands out in this part of my chart?', 'How might that show up in everyday life?'];
  if (seed.palace) return [`${seed.label || seed.palace}主要看什么？`, '这个宫位里哪颗星影响最大？', '能结合我的生活举个例子吗？'];
  return questions[seed.time || seed.dimension || 'overview'] ?? [seed.question || '这部分最值得关注的是什么？'];
}
