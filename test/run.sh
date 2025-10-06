# test/run.sh
set -e
if [ -d notebook/.git ]; then
  git -C notebook fetch --depth=1 origin
  git -C notebook reset --hard origin/master || git -C notebook reset --hard origin/main
else
  git clone --depth=1 https://github.com/pin3da/notebook notebook
fi

./bin/notebookgen ./notebook --author "Universidad Tecnologica de Pereira" --initials UTP -s 8 -c 2 --engine tectonic

