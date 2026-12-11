export function toggleHudDialog(dialog){
  if(dialog.open){dialog.close();return false;}
  for(const open of document.querySelectorAll('#play-screen dialog[open]'))open.close();
  dialog.showModal();
  return true;
}
