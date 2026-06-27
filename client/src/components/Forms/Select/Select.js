import React, { useState, useEffect } from 'react';
import Select from 'react-select-plus';
import 'react-select-plus/dist/react-select-plus.css';
import { flatten } from 'un-flatten-tree';

function MySelect(props) {
    const [options, setOptions] = useState(props.options || []);

    const disabled = props.disabled ? true : false;
    const multi = props.multi == null ? true : props.multi;
    const internaly = props.internaly;

    useEffect(() => {
        if (!internaly) {
            handleInitialize();
        }

        if (props.fce) {
            props.fce(props.input.value);
        }
    }, [props.url, internaly]);

    const handleInitialize = () => {
        return fetch(props.url)
            .then((response) => response.json())
            .then((json) => {
                if (props.url === '/api/categories') {
                    const list = flatten(
                        json,
                        (node) => node.children,
                        (node) => node
                    );
                    setOptions(list);
                } else {
                    setOptions(json);
                }
            });
    };

    const getOptions = (input) => {
        return fetch(props.url)
            .then((response) => response.json())
            .then((json) => {
                if (props.url === '/api/categories') {
                    const list = flatten(
                        json,
                        (node) => node.children,
                        (node) => node
                    );
                    return { options: list };
                }
                return { options: json };
            });
    };

    const { input, label, meta: { touched, error, warning } } = props;
    let formstyle = 'row form-group';
    let controlstyle = 'form-control';
    let row = '';
    let divStyle = '';
    let labelStyle = 'form-form-control-label';

    if (props.inline !== null) {
        row = 'row';
        divStyle = 'col-md-9';
        labelStyle = 'col-md-3 form-control-label';
    }
    if (label === '') {
        divStyle = 'col-md-12';
    }
    if (touched && !error && !warning) {
        formstyle = `${row} form-group has-success`;
        controlstyle = 'form-control form-control-success';
    } else if (touched && !error && warning) {
        formstyle = `${row} form-group has-warning`;
        controlstyle = 'form-control form-control-warning';
    } else if (touched && error) {
        formstyle = `${row} form-group has-danger has-feedback`;
        controlstyle = 'form-control form-control-danger';
    }

    return (
        <div className={formstyle}>
            {label !== '' && (
                <label className={labelStyle} htmlFor={label}>
                    {label}
                </label>
            )}
            <div className={divStyle}>
                {internaly ? (
                    <Select
                        autofocus
                        {...props}
                        className={controlstyle}
                        loadOptions={getOptions}
                        simpleValue
                        clearable={props.clearable}
                        disabled={disabled}
                        value={
                            props.input.value ? props.input.value : props.defaultvalue
                        }
                        multi={multi}
                        searchable={props.searchable}
                        onChange={(value) => (
                            props.input.onChange(value),
                            props.fce != null && props.fce(value)
                        )}
                        onBlur={() => props.input.onBlur(props.input.value)}
                        placeholder="Vybrat"
                    />
                ) : (
                    <Select.Async
                        {...props}
                        className={controlstyle}
                        multi={multi}
                        value={
                            props.input.value ? props.input.value : props.defaultvalue
                        }
                        onChange={(value) => (
                            props.input.onChange(value),
                            props.fce != null && props.fce(value)
                        )}
                        onBlur={() => props.input.onBlur(props.input.value)}
                        options={options}
                        valueKey={props.dataform.valueKey}
                        labelKey={props.dataform.labelKey}
                        backspaceRemoves
                        loadOptions={getOptions}
                        placeholder="Vybrat"
                    />
                )}

                {touched &&
                    ((error && <span className="help-block">{error}</span>) ||
                        (warning && (
                            <span className="help-block">{warning}</span>
                        )))}
            </div>
        </div>
    );
}

export default MySelect;
