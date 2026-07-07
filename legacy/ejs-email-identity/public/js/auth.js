function startAuth() {
    fetch('/auth/create-email', {
        method: 'POST',
        credentials: 'include'
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            window.location.href = '/dashboard?modal=new-email';
        }
    })
    .catch(err => console.error('Error:', err));
}

function continueAuth(redirectUrl) {
    window.location.href = redirectUrl;
}

async function createEmail() {
    try {
        const response = await fetch('/auth/create-email', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            credentials: 'include'
        });

        const data = await response.json();

        if (response.ok) {
            // If there's a redirect URL, go there, otherwise go to dashboard
            const urlParams = new URLSearchParams(window.location.search);
            const redirectUrl = urlParams.get('redirect_uri');

            if (redirectUrl) {
                window.location.href = redirectUrl;
            } else {
                window.location.href = '/dashboard';
            }
        } else {
            console.error('Failed to create email:', data.error);
            alert(data.error || 'Failed to create email');
        }
    } catch (error) {
        console.error('Error:', error);
        alert('An error occurred while creating your email');
    }
}

// Helper function to show error messages
function showError(message) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'bg-red-100 border-l-4 border-red-500 text-red-700 p-4 mb-4';
    errorDiv.textContent = message;
    document.body.insertBefore(errorDiv, document.body.firstChild);
    setTimeout(() => errorDiv.remove(), 5000);
}

// Helper function to show success messages
function showSuccess(message) {
    const successDiv = document.createElement('div');
    successDiv.className = 'bg-green-100 border-l-4 border-green-500 text-green-700 p-4 mb-4';
    successDiv.textContent = message;
    document.body.insertBefore(successDiv, document.body.firstChild);
    setTimeout(() => successDiv.remove(), 5000);
}