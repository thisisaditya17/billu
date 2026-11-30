-- "Install Billu": a double-clickable app that runs the bundled install script
-- (the same one as scripts/Install Billu.command) and reports how it went.
on run
	set installer to quoted form of POSIX path of (path to resource "install.sh")
	set progress total steps to -1
	set progress description to "Installing Billu…"
	set progress additional description to "Downloading the newest Billu and checking it. This takes a minute or two."
	try
		do shell script "/bin/bash " & installer
		display dialog "Billu is installed and on the way to your desktop ✨" & return & return & ¬
			"Your settings are kept, and from now on Billu updates itself." buttons {"Yay!"} default button 1 ¬
			with title "Billu" giving up after 60
	on error message number code
		if code is -128 then return
		display dialog message buttons {"OK"} default button 1 with title "Billu" with icon caution giving up after 120
	end try
end run
