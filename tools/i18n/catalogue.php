<?php
declare(strict_types=1);
// Usage: php catalogue.php export|check|build chemin/FreshRSS messages.json [nouveau_dossier]
if(!isset($argv)||count($argv)<4)throw new RuntimeException('Usage: export|check|build root file [out]');
function readText(string $path):string {
 $s=file_get_contents($path);
 if($s===false)throw new RuntimeException($path);
 return $s;
}
/** @return array<array-key,mixed> */
function loadMessages(string $path):array {
 $values=require $path;
 if(!is_array($values))throw new RuntimeException($path);
 return $values;
}
[$script,$mode,$root,$file]=$argv;
if(!in_array($mode,['export','check','build'],true)) throw new RuntimeException('mode');
/** @param array<array-key,mixed> $a
 * @param array<string,string> $out
 * @param-out array<string,string> $out
 */
function leaves(array $a,string $prefix,array &$out):void {
 foreach($a as $k=>$v){
  $p=$prefix.'.'.$k;
  if(is_array($v)){leaves($v,$p,$out);continue;}
  if(!is_string($v)||isset($out[$p]))throw new RuntimeException($p);
  $out[$p]=$v;
 }
}
/** @return list<string> */
function signature(string $s):array {
 preg_match_all('~%(?:\d+\$)?[+0 -]*\d*(?:\.\d+)?[bcdeEfFgGosuxX%]|</?[a-zA-Z][^>]*>~u',$s,$m);
 return $m[0];
}
/** @param array<array-key,mixed> $a
 * @param array<string,string> $changes
 */
function replaceValues(array &$a,string $prefix,array $changes):void {
 foreach($a as $k=>&$v){
  $p=$prefix.'.'.$k;
  if(is_array($v))replaceValues($v,$p,$changes);
  elseif(isset($changes[$p]))$v=$changes[$p];
 }
}
$base=$root.'/app/i18n';
$catalog=[];$paths=[];
foreach((glob($base.'/*',GLOB_ONLYDIR) ?: []) as $dir){
 $lang=basename($dir);
 foreach((glob($dir.'/*.php') ?: []) as $path){
  $domain=basename($path,'.php');
  if(in_array($domain,['plurals'],true))continue;
  $flat=[];leaves(loadMessages($path),$domain,$flat);
  foreach($flat as $key=>$v){$catalog[$key][$lang]=$v;$paths[$key][$lang]=$path;}
 }
}
if($catalog===[])throw new RuntimeException('Source introuvable');
ksort($catalog);
foreach($catalog as &$row)uksort($row,fn($a,$b)=>(['fr'=>0,'en'=>1,'zh-CN'=>2][$a]??3)<=> (['fr'=>0,'en'=>1,'zh-CN'=>2][$b]??3) ?: strcmp($a,$b));
unset($row);
echo count($catalog)." clés, ".array_sum(array_map('count',$catalog))." chaînes\n";
if($mode==='export'){
 if(file_exists($file))throw new RuntimeException('Destination existante');
 file_put_contents($file,json_encode($catalog,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR)."\n");exit;
}
$new=json_decode(readText($file),true,512,JSON_THROW_ON_ERROR);
if(!is_array($new)||count($new)!==count($catalog))throw new RuntimeException('Clés');
$changes=[];
foreach($catalog as $key=>$langs){
 if(!isset($new[$key])||!is_array($new[$key])||count($new[$key])!==count($langs))throw new RuntimeException("Clé $key");
 foreach($langs as $lang=>$old){
  $v=$new[$key][$lang]??null;
  if(!is_string($v)||signature($v)!==signature($old)||($v!==$old && (trim($v)===''||str_contains($v,"\0")||preg_match("/[\r\n]| -> /",$v)===1)))throw new RuntimeException("Contrôle $key $lang");
  if($v!==$old)$changes[$paths[$key][$lang]][$key]=$v;
 }
}
echo count($changes)." fichiers modifiés\n";
if($mode==='check')exit;
$dest=$argv[4]??'';
if($dest===''||file_exists($dest)||!mkdir($dest,0755,true))throw new RuntimeException('Dossier neuf requis');
foreach((glob($base.'/*/*.php') ?: []) as $p){
 $d=$dest.'/'.basename(dirname($p));if(!is_dir($d))mkdir($d);
 $to=$d.'/'.basename($p);
 if(!isset($changes[$p])){if(!copy($p,$to))throw new RuntimeException($p);continue;}
 $a=loadMessages($p);replaceValues($a,basename($p,'.php'),$changes[$p]);
 $list=[];leaves($a,basename($p,'.php'),$list);
 $names=array_keys($list);$i=0;$after=false;$bytes='';
 foreach(token_get_all(readText($p)) as $tok){
  $part=is_array($tok)?$tok[1]:$tok;
  $kind=is_array($tok)?$tok[0]:null;
  if($after && $kind===T_CONSTANT_ENCAPSED_STRING){
   $key=$names[$i++]??throw new RuntimeException($p);
   if(isset($changes[$p][$key]))$part=var_export($list[$key],true);
  }
  if($kind!==T_WHITESPACE)$after=($kind===T_DOUBLE_ARROW);
  $bytes.=$part;
 }
 if($i!==count($list)||file_put_contents($to,$bytes)!==strlen($bytes)|| (require $to)!==$a)throw new RuntimeException($p);
}
