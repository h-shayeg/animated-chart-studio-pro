# shellcheck shell=bash
# Shared by the scripts in this folder: messages, stopping at the first error, and .env lines.

if [[ -t 1 ]]; then
  bold=$'\e[1m' green=$'\e[32m' red=$'\e[31m' yellow=$'\e[33m' reset=$'\e[0m'
else
  # No colours in files, such as the logs of the nightly jobs.
  bold='' green='' red='' yellow='' reset=''
fi
say() { printf '\n%s==> %s%s\n' "$bold" "$*" "$reset"; }
ok() { printf '%s    %s%s\n' "$green" "$*" "$reset"; }
warn() { printf '%s    %s%s\n' "$yellow" "$*" "$reset"; }
fail() {
  trap - ERR
  printf '\n%sSTOPPED: %s%s\n' "$red" "$*" "$reset" >&2
  exit 1
}
trap 'fail "the command on line $LINENO failed: $BASH_COMMAND"' ERR

# set_env NAME VALUE: writes NAME=VALUE in .env, in place of the line that sets NAME, or at the
# end when there is none. The file keeps its owner and permissions.
set_env() {
  local name=$1 value=$2 changed
  changed=$(awk -v name="$name" -v value="$value" '
    index($0, name "=") == 1 { if (!done) print name "=" value; done = 1; next }
    { print }
    END { if (!done) print name "=" value }
  ' .env)
  printf '%s\n' "$changed" > .env
}

# get_env NAME: the value NAME has in .env, or nothing.
get_env() {
  sed -n "s/^$1=//p" .env 2> /dev/null | tail -n 1
}
