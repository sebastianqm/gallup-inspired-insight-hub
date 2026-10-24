import {it,expect} from 'vitest';
import {scrollChatEnd} from './chat-scroll';
it('never returns a non-function scroll value as React cleanup',()=>{
  const target={scrollIntoView:()=>42};
  expect(scrollChatEnd(target)).toBeUndefined();
  expect(scrollChatEnd(null)).toBeUndefined();
});