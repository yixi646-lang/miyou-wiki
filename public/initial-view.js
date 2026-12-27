(() => {
  if(new URLSearchParams(location.search).size!==0)return;
  document.documentElement.dataset.screen='home';
  document.documentElement.dataset.sidebar='hidden';
  // 仅在首页预取原图，与随后创建的 img 共用浏览器请求。
  import('./visual-assets.mjs').then(({homeCovers})=>{
    if(document.documentElement.dataset.screen!=='home')return;
    for(const [game,cover] of Object.entries(homeCovers)){
      const link=document.createElement('link');
      link.rel='preload';link.as='image';link.href='/assets/'+game+'/branding/'+cover.file;
      document.head.append(link);
    }
  }).catch(()=>{});
})();
