/* Instalación y arranque sin conexión.
   Registra sw.js y pide al navegador que no borre los datos guardados
   (tracks, rutómetros y teselas) cuando ande justo de espacio. */
(function(){
  if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
  window.addEventListener('load',function(){
    navigator.serviceWorker.register('sw.js').catch(function(e){console.warn('Sin modo offline:',e);});
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});
  });
})();
